// Listing photos: limits, client-side checks, and the save flow shared by the
// create (SellForm) and edit (EditListingForm) forms.
//
// The browser never writes listing photos to storage itself. Photos are
// staged locally in PhotoManager and sent to the API on save
// (POST /listings/{id}/images), which validates, stores and attaches them.
// The checks here are for user experience only; the API is authoritative.

import {
  ApiError,
  importListingImageUrls,
  updateListing,
  uploadListingImageFiles,
  type ListingImage,
} from "@/lib/api";

export const MAX_LISTING_PHOTOS = 3;
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const ACCEPTED_PHOTO_TYPES = ACCEPTED_TYPES.join(",");

// Phone photos are often 3–6 MB, so files over the limit are shrunk in the
// browser before being rejected.
const MAX_DIMENSION = 2048;
const JPEG_QUALITIES = [0.85, 0.75, 0.68, 0.6];

/**
 * A photo in the listing form:
 * - `existing`: already stored by the API (has `url`);
 * - `file`: a local file staged for upload (`previewUrl` is an object URL);
 * - `remote`: a public https image URL the API will download on save.
 */
export type PhotoItem =
  | { kind: "existing"; key: string; url: string; altText: string }
  | {
      kind: "file";
      key: string;
      file: File;
      previewUrl: string;
      altText: string;
      uploading?: boolean;
      error?: string;
    }
  | { kind: "remote"; key: string; sourceUrl: string; altText: string; uploading?: boolean; error?: string };

export type PendingPhotoItem = Exclude<PhotoItem, { kind: "existing" }>;

export const isPendingPhoto = (photo: PhotoItem): photo is PendingPhotoItem => photo.kind !== "existing";

export const photoSrc = (photo: PhotoItem) =>
  photo.kind === "existing" ? photo.url : photo.kind === "file" ? photo.previewUrl : photo.sourceUrl;

export function revokePhotoPreview(photo: PhotoItem) {
  if (photo.kind === "file") URL.revokeObjectURL(photo.previewUrl);
}

export function toPhotoItems(images: ListingImage[] | undefined): PhotoItem[] {
  return [...(images ?? [])]
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .map((image) => ({
      kind: "existing" as const,
      key: image.id ?? crypto.randomUUID(),
      url: image.url,
      altText: image.altText ?? "",
    }));
}

/** The `images` body for PATCH /listings/{id}, in display order. */
export const toImagesBody = (photos: PhotoItem[]) =>
  photos
    .filter((p): p is Extract<PhotoItem, { kind: "existing" }> => p.kind === "existing")
    .map((p) => ({ url: p.url, ...(p.altText.trim() ? { altText: p.altText.trim() } : {}) }));

export function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

/** The API's `error.message`, falling back to the given text. */
export function photoErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    const message = (error.data as { error?: { message?: unknown } } | null)?.error?.message;
    if (typeof message === "string" && message.trim()) return message;
  }
  return fallback;
}

export type PreparedPhoto = { file: File } | { error: "type" | "size" };

/** Checks a picked file's type and size, shrinking it if it's over the limit. */
export async function preparePhotoFile(file: File): Promise<PreparedPhoto> {
  if (!ACCEPTED_TYPES.includes(file.type)) return { error: "type" };
  if (file.size <= MAX_PHOTO_BYTES) return { file };
  const shrunk = await shrinkToJpeg(file).catch(() => null);
  return shrunk ? { file: shrunk } : { error: "size" };
}

async function shrinkToJpeg(file: File): Promise<File | null> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    // JPEG has no transparency; give PNG/WebP cut-outs a white background.
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    for (const quality of JPEG_QUALITIES) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size <= MAX_PHOTO_BYTES) {
        const name = file.name.replace(/\.[^./]+$/, "") + ".jpg";
        return new File([blob], name, { type: "image/jpeg", lastModified: file.lastModified });
      }
    }
    return null;
  } finally {
    bitmap.close();
  }
}

export type SavePhotosResult = {
  /** The photo list with every uploaded item turned into an `existing` one. */
  photos: PhotoItem[];
  /** The first failure, or null if every pending photo was stored. */
  error: unknown;
};

/**
 * Uploads a listing's staged photos and puts them in the user's order.
 *
 * Assumes the listing's stored images already match the `existing` items in
 * `photos` (true right after create, and right after the edit form's PATCH).
 * New files go in one multipart request and new URLs in one `{ urls }`
 * request; the API appends them, so the last N images of each response are
 * the new ones in the order sent. If the final order or alt text then differs
 * from what the API has, one more PATCH sets the complete ordered list.
 *
 * Failed items stay pending with an `error`, so they can be retried by
 * calling this again with `onlyKeys`.
 */
export async function saveListingPhotos(
  listingId: string,
  photos: PhotoItem[],
  { fallbackError, onlyKeys }: { fallbackError: string; onlyKeys?: string[] },
): Promise<SavePhotosResult> {
  const selected = (p: PhotoItem): p is PendingPhotoItem => isPendingPhoto(p) && (!onlyKeys || onlyKeys.includes(p.key));
  const files = photos.filter((p): p is Extract<PhotoItem, { kind: "file" }> => selected(p) && p.kind === "file");
  const remotes = photos.filter((p): p is Extract<PhotoItem, { kind: "remote" }> => selected(p) && p.kind === "remote");

  const storedUrl = new Map<string, string>();
  const failed = new Map<string, string>();
  let firstError: unknown = null;
  let serverImages: ListingImage[] | null = null;

  const upload = async (items: PendingPhotoItem[], send: () => Promise<{ data: ListingImage[] }>) => {
    if (items.length === 0) return;
    try {
      const { data } = await send();
      serverImages = data;
      const added = data.slice(-items.length);
      items.forEach((item, i) => {
        if (added[i]) storedUrl.set(item.key, added[i].url);
      });
    } catch (error) {
      firstError ??= error;
      const message = photoErrorMessage(error, fallbackError);
      for (const item of items) failed.set(item.key, message);
    }
  };

  // Sequential, so the second response reflects both uploads.
  await upload(files, () => uploadListingImageFiles(listingId, files.map((p) => p.file)));
  await upload(remotes, () => importListingImageUrls(listingId, remotes.map((p) => p.sourceUrl)));

  const next: PhotoItem[] = photos.map((photo) => {
    const url = storedUrl.get(photo.key);
    if (url) {
      revokePhotoPreview(photo);
      return { kind: "existing", key: photo.key, url, altText: photo.altText };
    }
    if (isPendingPhoto(photo) && failed.has(photo.key)) {
      return { ...photo, uploading: false, error: failed.get(photo.key) };
    }
    return photo;
  });

  // New photos land at the end without alt text; fix order/alt text if needed.
  const stored = serverImages as ListingImage[] | null;
  if (stored) {
    const desired = toImagesBody(next);
    const current = [...stored]
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
      .map((image) => ({ url: image.url, altText: image.altText ?? "" }));
    const matches =
      desired.length === current.length &&
      desired.every((image, i) => image.url === current[i].url && (image.altText ?? "") === current[i].altText);
    if (!matches) {
      try {
        await updateListing(listingId, { images: desired });
      } catch (error) {
        firstError ??= error;
      }
    }
  }

  return { photos: next, error: firstError };
}
