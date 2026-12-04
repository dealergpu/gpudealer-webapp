'use client';

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { ArrowLeft, ArrowRight, ImagePlus, Link2, Loader2, RotateCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ACCEPTED_PHOTO_TYPES,
  MAX_LISTING_PHOTOS,
  MAX_PHOTO_BYTES,
  isHttpsUrl,
  photoSrc,
  preparePhotoFile,
  revokePhotoPreview,
  type PhotoItem,
} from "@/lib/listing-photos";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/format";

export type { PhotoItem } from "@/lib/listing-photos";

const MAX_PHOTO_MB = MAX_PHOTO_BYTES / (1024 * 1024);

type PhotoManagerProps = {
  photos: PhotoItem[];
  setPhotos: Dispatch<SetStateAction<PhotoItem[]>>;
  /** Disables editing while the parent form is saving. */
  disabled?: boolean;
  /** Re-uploads one failed photo. Without it, failed photos have no Retry button. */
  onRetry?: (key: string) => void;
};

/**
 * Stages listing photos locally (object-URL previews). Nothing is uploaded
 * here; the parent form sends the photos to the API when it saves.
 */
export function PhotoManager({ photos, setPhotos, disabled = false, onRetry }: PhotoManagerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { t } = useI18n();
  const ph = t.photos;
  const [pickError, setPickError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [remoteUrl, setRemoteUrl] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);

  // Revoke object URLs still in use when the form goes away.
  const latestPhotos = useRef(photos);
  useEffect(() => {
    latestPhotos.current = photos;
  }, [photos]);
  useEffect(() => () => latestPhotos.current.forEach(revokePhotoPreview), []);

  const full = photos.length >= MAX_LISTING_PHOTOS;
  const locked = disabled || preparing;

  const update = (key: string, altText: string) =>
    setPhotos((prev) => prev.map((p) => (p.key === key ? { ...p, altText } : p)));

  const handleFiles = async (files: File[]) => {
    if (files.length === 0) return;
    const errors: string[] = [];
    const room = MAX_LISTING_PHOTOS - photos.length;
    const picked = files.slice(0, Math.max(room, 0));
    if (files.length > picked.length) errors.push(fmt(ph.maxPhotos, { max: MAX_LISTING_PHOTOS }));

    setPreparing(true);
    const prepared = await Promise.all(picked.map(preparePhotoFile));
    setPreparing(false);

    const items: PhotoItem[] = [];
    prepared.forEach((result, i) => {
      const name = picked[i].name;
      if ("error" in result) {
        errors.push(
          result.error === "type"
            ? fmt(ph.typeNotAllowed, { name })
            : fmt(ph.tooLarge, { name, max: MAX_PHOTO_MB }),
        );
        return;
      }
      items.push({
        kind: "file",
        key: crypto.randomUUID(),
        file: result.file,
        previewUrl: URL.createObjectURL(result.file),
        altText: "",
      });
    });
    setPickError(errors.length > 0 ? errors.join(" ") : null);

    // Re-check the room: photos may have changed while files were shrinking.
    setPhotos((prev) => {
      const fits = items.slice(0, Math.max(MAX_LISTING_PHOTOS - prev.length, 0));
      items.slice(fits.length).forEach(revokePhotoPreview);
      return [...prev, ...fits];
    });
  };

  const addRemoteUrl = () => {
    const url = remoteUrl.trim();
    if (!isHttpsUrl(url)) {
      setUrlError(ph.urlInvalid);
      return;
    }
    if (full) {
      setUrlError(fmt(ph.maxPhotos, { max: MAX_LISTING_PHOTOS }));
      return;
    }
    setPhotos((prev) => [...prev, { kind: "remote", key: crypto.randomUUID(), sourceUrl: url, altText: "" }]);
    setRemoteUrl("");
    setUrlError(null);
  };

  const remove = (key: string) =>
    setPhotos((prev) => {
      const photo = prev.find((p) => p.key === key);
      if (photo) revokePhotoPreview(photo);
      return prev.filter((p) => p.key !== key);
    });

  const move = (index: number, delta: number) =>
    setPhotos((prev) => {
      const next = [...prev];
      const [photo] = next.splice(index, 1);
      next.splice(index + delta, 0, photo);
      return next;
    });

  return (
    <div className="space-y-4">
      {photos.length > 0 && (
        <ul className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          {photos.map((photo, index) => {
            const uploading = photo.kind !== "existing" && photo.uploading;
            const error = photo.kind !== "existing" ? photo.error : undefined;
            return (
              <li key={photo.key} className="rounded-md border border-border overflow-hidden bg-card">
                <div className="relative aspect-[4/3] bg-muted">
                  <img
                    src={photoSrc(photo)}
                    alt={photo.altText || fmt(ph.photoN, { n: index + 1 })}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                  {index === 0 && (
                    <span className="absolute left-2 top-2 rounded bg-foreground/80 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-background">
                      {ph.cover}
                    </span>
                  )}
                  {uploading && (
                    <div className="absolute inset-0 flex items-center justify-center bg-background/60">
                      <Loader2 className="h-6 w-6 animate-spin text-foreground" aria-label={ph.uploading} />
                    </div>
                  )}
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon"
                    className="absolute right-2 top-2 h-7 w-7"
                    aria-label={fmt(ph.removePhoto, { n: index + 1 })}
                    disabled={disabled}
                    onClick={() => remove(photo.key)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>

                <div className="space-y-2 p-2">
                  {error && (
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-destructive" role="alert">{error}</p>
                      {onRetry && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 shrink-0"
                          disabled={disabled}
                          onClick={() => onRetry(photo.key)}
                        >
                          <RotateCw className="mr-1 h-3 w-3" /> {ph.retry}
                        </Button>
                      )}
                    </div>
                  )}
                  <Input
                    value={photo.altText}
                    onChange={(e) => update(photo.key, e.target.value)}
                    placeholder={ph.altPlaceholder}
                    aria-label={fmt(ph.altLabel, { n: index + 1 })}
                    className="h-8 text-xs"
                    disabled={disabled}
                  />
                  <div className="flex justify-between">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      aria-label={fmt(ph.moveEarlier, { n: index + 1 })}
                      disabled={disabled || index === 0}
                      onClick={() => move(index, -1)}
                    >
                      <ArrowLeft className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      aria-label={fmt(ph.moveLater, { n: index + 1 })}
                      disabled={disabled || index === photos.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_PHOTO_TYPES}
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            void handleFiles(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
        <Button
          type="button"
          variant="outline"
          disabled={locked || full}
          onClick={() => inputRef.current?.click()}
        >
          {preparing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ImagePlus className="mr-2 h-4 w-4" />}
          {preparing ? ph.preparing : ph.addPhotos}
        </Button>
        <p className="text-xs text-muted-foreground">
          {fmt(ph.hint, { count: photos.length, max: MAX_LISTING_PHOTOS, maxMb: MAX_PHOTO_MB })}
        </p>
      </div>
      {pickError && <p className="text-sm text-destructive" role="alert">{pickError}</p>}

      <div className="space-y-2">
        <label htmlFor="photo-url" className="text-sm font-medium">{ph.addFromUrl}</label>
        <div className="flex gap-2">
          <Input
            id="photo-url"
            type="url"
            inputMode="url"
            value={remoteUrl}
            placeholder={ph.urlPlaceholder}
            aria-invalid={!!urlError}
            disabled={locked || full}
            onChange={(e) => {
              setRemoteUrl(e.target.value);
              if (urlError) setUrlError(null);
            }}
            onKeyDown={(e) => {
              // Enter would submit the whole listing form.
              if (e.key === "Enter") {
                e.preventDefault();
                addRemoteUrl();
              }
            }}
          />
          <Button
            type="button"
            variant="outline"
            className="shrink-0"
            disabled={locked || full || remoteUrl.trim() === ""}
            onClick={addRemoteUrl}
          >
            <Link2 className="mr-2 h-4 w-4" /> {ph.addUrl}
          </Button>
        </div>
        {urlError && <p className="text-sm text-destructive" role="alert">{urlError}</p>}
      </div>
    </div>
  );
}
