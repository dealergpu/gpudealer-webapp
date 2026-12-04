import { customFetch } from "./custom-fetch";
import { getUploadListingImagesUrl } from "./generated/api";
import type { ListingImagesResponse } from "./generated/api.schemas";

// POST /listings/{id}/images. The generated `uploadListingImages` JSON-encodes
// its body, which can't carry files, so use these instead. customFetch adds
// the bearer token and leaves Content-Type alone for FormData, letting the
// browser set the multipart boundary.

/** Uploads files (JPEG/PNG/WebP, ≤2 MB each, ≤3) as multipart `files`. */
export function uploadListingImageFiles(listingId: string, files: File[]): Promise<ListingImagesResponse> {
  const body = new FormData();
  for (const file of files) body.append("files", file, file.name);
  return customFetch<ListingImagesResponse>(getUploadListingImagesUrl(listingId), { method: "POST", body });
}

/** Has the API download and store public https image URLs (≤3). */
export function importListingImageUrls(listingId: string, urls: string[]): Promise<ListingImagesResponse> {
  return customFetch<ListingImagesResponse>(getUploadListingImagesUrl(listingId), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ urls }),
  });
}
