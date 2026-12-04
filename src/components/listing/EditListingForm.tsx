'use client';

import { useState, type ComponentProps, type ReactNode } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { useI18n } from "@/i18n/client";
import type { Messages } from "@/i18n/messages";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import {
  ApiError,
  ListingCategory,
  ListingCondition,
  getGetListingQueryKey,
  getGetListingsQueryKey,
  useGetListing,
  useGetMyProfile,
  useUpdateListing,
  type Listing,
  type ListingUpdate,
} from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { createClientSafely } from "@/lib/supabase/client";
import { photoPathFromUrl, removeListingPhotos } from "@/lib/supabase/listing-photos";
import { PhotoManager } from "@/components/listing/PhotoManager";
import { fmt } from "@/i18n/format";
import {
  MAX_LISTING_PHOTOS,
  isPendingPhoto,
  photoErrorMessage,
  photoSrc,
  saveListingPhotos,
  toImagesBody,
  toPhotoItems,
  type PhotoItem,
} from "@/lib/listing-photos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { PageHeader } from "@/components/layout/PageHeader";
import { listingPath } from "@/lib/listing-path";

// All inputs are held as strings and converted on save, so "cleared" is
// simply "" and react-hook-form's dirty tracking works on raw input values.
const makeEditSchema = (t: Messages) => {
  const e = t.editListing;
  const optionalInt = z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d+$/.test(v), e.wholeNumber);
  return z.object({
  title: z.string().trim().min(5, t.sell.titleMin),
  description: z.string().max(10000, e.descriptionTooLong),
  category: z.nativeEnum(ListingCategory),
  condition: z.nativeEnum(ListingCondition),
  manufacturer: z.string(),
  model: z.string(),
  gpuModel: z.string(),
  vramGb: optionalInt,
  quantity: z.string().trim().refine((v) => /^\d+$/.test(v) && Number(v) >= 1, t.sell.quantityMin),
  price: z.string().trim().refine((v) => v !== "" && Number(v) > 0, e.priceAboveZero),
  currency: z.string().trim().regex(/^[A-Za-z]{3}$/, e.currencyCode),
  locationCountry: z.string(),
  locationRegion: z.string(),
  locationCity: z.string(),
  cpuModel: z.string(),
  ramGb: optionalInt,
  storageGb: optionalInt,
  memoryType: z.string(),
  memorySpeed: optionalInt,
  memoryCapacityGb: optionalInt,
  ecc: z.enum(["", "yes", "no"]),
  formFactor: z.string(),
  });
};

type EditValues = z.infer<ReturnType<typeof makeEditSchema>>;
type FieldName = keyof EditValues;

const TEXT_FIELDS = [
  "description", "manufacturer", "model", "gpuModel", "locationCountry",
  "locationRegion", "locationCity", "cpuModel", "memoryType", "formFactor",
] as const;
const INT_FIELDS = ["vramGb", "ramGb", "storageGb", "memorySpeed", "memoryCapacityGb"] as const;

function toFormValues(listing: Listing): EditValues {
  const str = (v: string | number | null | undefined) => (v == null ? "" : String(v));
  return {
    title: listing.title,
    description: str(listing.description),
    category: listing.category,
    condition: listing.condition,
    manufacturer: str(listing.manufacturer),
    model: str(listing.model),
    gpuModel: str(listing.gpuModel),
    vramGb: str(listing.vramGb),
    quantity: str(listing.quantity ?? 1),
    price: str(listing.price),
    currency: listing.currency,
    locationCountry: str(listing.locationCountry),
    locationRegion: str(listing.locationRegion),
    locationCity: str(listing.locationCity),
    cpuModel: str(listing.cpuModel),
    ramGb: str(listing.ramGb),
    storageGb: str(listing.storageGb),
    memoryType: str(listing.memoryType),
    memorySpeed: str(listing.memorySpeed),
    memoryCapacityGb: str(listing.memoryCapacityGb),
    ecc: listing.ecc == null ? "" : listing.ecc ? "yes" : "no",
    formFactor: str(listing.formFactor),
  };
}

/** Builds the PATCH body from only the fields the user actually changed. */
function toUpdateBody(values: EditValues, dirty: Partial<Record<FieldName, boolean>>): ListingUpdate {
  const body: ListingUpdate = {};
  const isDirty = (name: FieldName) => dirty[name] === true;

  if (isDirty("title")) body.title = values.title.trim();
  if (isDirty("category")) body.category = values.category;
  if (isDirty("condition")) body.condition = values.condition;
  if (isDirty("quantity")) body.quantity = Number(values.quantity);
  if (isDirty("price")) body.price = Number(values.price);
  if (isDirty("currency")) body.currency = values.currency.trim().toUpperCase();
  if (isDirty("ecc")) body.ecc = values.ecc === "" ? null : values.ecc === "yes";
  for (const name of TEXT_FIELDS) {
    if (isDirty(name)) body[name] = values[name].trim() || null;
  }
  for (const name of INT_FIELDS) {
    if (isDirty(name)) body[name] = values[name].trim() === "" ? null : Number(values[name]);
  }
  return body;
}

/** Identifies the stored photos (order + alt text), to detect changes. */
const storedPhotosSignature = (photos: PhotoItem[]) =>
  JSON.stringify(photos.filter((p) => !isPendingPhoto(p)).map((p) => [photoSrc(p), p.altText.trim()]));

/** `error.fields` values may be a message or a list of messages. */
function fieldMessage(value: unknown, fallback: string): string {
  if (Array.isArray(value)) return value.map(String).join(" ");
  return typeof value === "string" ? value : fallback;
}

export function EditListingForm({ listingId }: { listingId: string }) {
  const listingQuery = useGetListing(listingId);
  const profileQuery = useGetMyProfile();
  const { t } = useI18n();
  const e = t.editListing;

  if (listingQuery.isLoading || profileQuery.isLoading) {
    return <PageShell><p className="text-muted-foreground">{e.loading}</p></PageShell>;
  }

  if (listingQuery.error?.status === 404) {
    return (
      <PageShell>
        <Notice title={e.notFoundTitle} body={e.notFoundBody} />
      </PageShell>
    );
  }

  if (listingQuery.isError || profileQuery.isError || !listingQuery.data || !profileQuery.data) {
    return (
      <PageShell>
        <Notice title={e.loadFailedTitle} body={e.loadFailedBody} />
      </PageShell>
    );
  }

  const listing = listingQuery.data.data;
  if (listing.sellerId !== profileQuery.data.data.id) {
    return (
      <PageShell>
        <Notice title={e.notOwnerTitle} body={e.notOwnerBody} />
      </PageShell>
    );
  }

  // Keyed by listing so the form re-initialises if the listing changes.
  return <EditListingFields key={listing.id} listing={listing} />;
}

function EditListingFields({ listing }: { listing: Listing }) {
  const router = useRouter();
  const { t } = useI18n();
  const e = t.editListing;
  const s = t.sell;
  const [editSchema] = useState(() => makeEditSchema(t));
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [supabase] = useState(createClientSafely);
  const updateListing = useUpdateListing();

  const [photos, setPhotos] = useState<PhotoItem[]>(() => toPhotoItems(listing.images));
  // The photos the API has stored, in order. Moves forward after each save.
  const [storedPhotos, setStoredPhotos] = useState<PhotoItem[]>(() => photos);
  const [photosError, setPhotosError] = useState<string | null>(null);
  // "saving" → PATCH /listings/{id}; "uploading" → new photos.
  const [phase, setPhase] = useState<"idle" | "saving" | "uploading">("idle");
  const busy = phase !== "idle";
  // The slug can change when a draft's title is edited; keep the latest.
  const [savedListing, setSavedListing] = useState(listing);

  const form = useForm<EditValues>({
    resolver: zodResolver(editSchema),
    defaultValues: toFormValues(listing),
  });
  const category = useWatch({ control: form.control, name: "category" });
  const condition = useWatch({ control: form.control, name: "condition" });
  const ecc = useWatch({ control: form.control, name: "ecc" });
  const { errors, dirtyFields } = form.formState;

  // Staged photos are only uploaded on save, so leaving uploads nothing.
  const handleCancel = () => router.push("/dashboard");

  const applyServerErrors = (error: ApiError, sentImages: PhotoItem[]) => {
    const fields = (error.data as { error?: { fields?: Record<string, unknown> } } | null)?.error?.fields;
    if (!fields) return false;
    const photoErrors: string[] = [];
    for (const [key, value] of Object.entries(fields)) {
      const imageMatch = /^images\.(\d+)/.exec(key);
      if (imageMatch) {
        // Number the photo as the user sees it (pending photos weren't sent).
        const sentIndex = Number(imageMatch[1]);
        const shownIndex = photos.indexOf(sentImages[sentIndex]);
        const n = (shownIndex === -1 ? sentIndex : shownIndex) + 1;
        photoErrors.push(`${fmt(t.photos.photoN, { n })}: ${fieldMessage(value, e.invalidValue)}`);
      } else if (key in editSchema.shape) {
        form.setError(key as FieldName, { message: fieldMessage(value, e.invalidValue) });
      }
    }
    setPhotosError(photoErrors.length > 0 ? photoErrors.join(" ") : null);
    return true;
  };

  /** Handles 401/403 the same way for every request; returns true if handled. */
  const handleAuthErrors = (error: unknown) => {
    if (!(error instanceof ApiError)) return false;
    if (error.status === 401) {
      toast({ title: e.sessionExpired, description: e.signInAgain, variant: "destructive" });
      router.push("/sign-in");
      return true;
    }
    if (error.status === 403) {
      toast({ title: e.notOwnerTitle, variant: "destructive" });
      return true;
    }
    return false;
  };

  /** Best-effort delete of original photos the user removed (own folder only). */
  const cleanUpRemovedPhotos = (kept: PhotoItem[]) => {
    if (!supabase || !user) return;
    const keptUrls = new Set(kept.map(photoSrc));
    const removed = storedPhotos
      .filter((p) => !isPendingPhoto(p) && !keptUrls.has(photoSrc(p)))
      .map((p) => photoPathFromUrl(photoSrc(p)))
      // Only files in the user's own folder — anything else isn't theirs to delete.
      .filter((path): path is string => !!path && path.startsWith(`${user.id}/`));
    void removeListingPhotos(supabase, removed);
  };

  /** Uploads staged photos (all, or only `onlyKeys`); returns the error, if any. */
  const uploadPhotos = async (current: PhotoItem[], onlyKeys?: string[]) => {
    setPhase("uploading");
    setPhotos(
      current.map((p) =>
        isPendingPhoto(p) && (!onlyKeys || onlyKeys.includes(p.key)) ? { ...p, uploading: true, error: undefined } : p,
      ),
    );
    const result = await saveListingPhotos(listing.id, current, { fallbackError: t.photos.uploadFailed, onlyKeys });
    setPhotos(result.photos);
    if (!result.error) setStoredPhotos(result.photos.filter((p) => !isPendingPhoto(p)));
    return result.error;
  };

  const reportPhotoError = (error: unknown) => {
    if (handleAuthErrors(error)) return;
    toast({
      title: e.photosPartialTitle,
      description: photoErrorMessage(error, t.photos.uploadFailed),
      variant: "destructive",
    });
  };

  const onSubmit = async (values: EditValues) => {
    if (busy) return;
    const snapshot = photos;
    const body = toUpdateBody(values, dirtyFields);
    const hasPending = snapshot.some(isPendingPhoto);
    const storedChanged = storedPhotosSignature(snapshot) !== storedPhotosSignature(storedPhotos);
    // Only the existing photos the user kept, in order. Applying removals
    // first leaves room under the photo limit for the new uploads.
    if (storedChanged) body.images = toImagesBody(snapshot);
    if (Object.keys(body).length === 0 && !hasPending) {
      toast({ title: e.noChanges });
      return;
    }

    setPhotosError(null);
    let latest = savedListing;
    if (Object.keys(body).length > 0) {
      setPhase("saving");
      try {
        latest = (await updateListing.mutateAsync({ id: listing.id, data: body })).data;
      } catch (err) {
        setPhase("idle");
        const error = err as ApiError;
        if (handleAuthErrors(error)) return;
        if (error.status === 404) {
          toast({ title: e.notFoundTitle, description: e.removed, variant: "destructive" });
          return;
        }
        if (error.status === 400 && applyServerErrors(error, snapshot.filter((p) => !isPendingPhoto(p)))) {
          toast({ title: e.fixFields, variant: "destructive" });
          return;
        }
        toast({ title: e.saveFailed, description: e.pleaseTryAgain, variant: "destructive" });
        return;
      }
      // The field changes are saved, whatever happens to the photos next.
      setSavedListing(latest);
      form.reset(values);
      if (storedChanged) {
        cleanUpRemovedPhotos(snapshot);
        setStoredPhotos(snapshot.filter((p) => !isPendingPhoto(p)));
      }
      queryClient.invalidateQueries({ queryKey: getGetListingsQueryKey() });
      queryClient.invalidateQueries({ queryKey: getGetListingQueryKey(listing.id) });
    }

    if (hasPending) {
      const error = await uploadPhotos(snapshot);
      queryClient.invalidateQueries({ queryKey: getGetListingsQueryKey() });
      queryClient.invalidateQueries({ queryKey: getGetListingQueryKey(listing.id) });
      if (error) {
        // Stay on the page: failed photos show an error and a Retry button.
        setPhase("idle");
        reportPhotoError(error);
        return;
      }
    }

    toast({ title: e.updated, description: e.updatedBody });
    router.push(listingPath(latest));
    router.refresh();
  };

  const retryPhoto = async (key: string) => {
    if (busy) return;
    const error = await uploadPhotos(photos, [key]);
    setPhase("idle");
    queryClient.invalidateQueries({ queryKey: getGetListingQueryKey(listing.id) });
    if (error) reportPhotoError(error);
    else toast({ title: t.photos.uploaded });
  };

  const field = (name: FieldName, label: string, input: ReactNode, required = false) => (
    <div className="space-y-2">
      <Label htmlFor={name} className={required ? "font-semibold" : undefined}>
        {label} {required && <span className="text-destructive">*</span>}
      </Label>
      {input}
      {errors[name] && <p className="text-sm text-destructive">{errors[name]?.message}</p>}
    </div>
  );

  const text = (name: FieldName, placeholder?: string, props: ComponentProps<typeof Input> = {}) => (
    <Input id={name} placeholder={placeholder} aria-invalid={!!errors[name]} {...props} {...form.register(name)} />
  );

  return (
    <PageShell
      title={e.title}
      subtitle={listing.title}
    >
      <form onSubmit={(e) => form.handleSubmit(onSubmit)(e)} noValidate>
        <Card className="overflow-hidden border-border mb-6">
          <CardHeader className="bg-muted/30 border-b border-border pb-4">
            <CardTitle>{s.basicInfo}</CardTitle>
            <CardDescription>{s.basicInfoDescription}</CardDescription>
          </CardHeader>
          <CardContent className="p-6 space-y-6">
            {field("title", s.listingTitle, text("title"), true)}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {field("category", s.category, (
                <Select
                  value={category}
                  onValueChange={(val) => form.setValue("category", val as ListingCategory, { shouldDirty: true })}
                >
                  <SelectTrigger id="category"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ListingCategory.GPU}>{t.categoryOptions.GPU}</SelectItem>
                    <SelectItem value={ListingCategory.SERVER}>{t.categoryOptions.SERVER}</SelectItem>
                    <SelectItem value={ListingCategory.MEMORY}>{t.categoryOptions.MEMORY}</SelectItem>
                    <SelectItem value={ListingCategory.OTHER}>{t.categoryOptions.OTHER}</SelectItem>
                  </SelectContent>
                </Select>
              ), true)}

              {field("condition", s.condition, (
                <Select
                  value={condition}
                  onValueChange={(val) => form.setValue("condition", val as ListingCondition, { shouldDirty: true })}
                >
                  <SelectTrigger id="condition"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ListingCondition.NEW}>{s.conditionNew}</SelectItem>
                    <SelectItem value={ListingCondition.USED}>{s.conditionUsed}</SelectItem>
                    <SelectItem value={ListingCondition.REFURBISHED}>{s.conditionRefurbished}</SelectItem>
                    <SelectItem value={ListingCondition.UNKNOWN}>{e.unknown}</SelectItem>
                  </SelectContent>
                </Select>
              ), true)}

              <div className="grid grid-cols-[1fr_6rem] gap-3">
                {field("price", e.pricePerUnit, text("price", "0.00", { inputMode: "decimal", className: "font-mono" }), true)}
                {field("currency", e.currency, text("currency", "USD", { maxLength: 3, className: "font-mono uppercase" }), true)}
              </div>

              {field("quantity", s.quantity, text("quantity", "1", { inputMode: "numeric" }), true)}
            </div>
          </CardContent>
        </Card>

        <Card className="overflow-hidden border-border mb-6">
          <CardHeader className="bg-muted/30 border-b border-border pb-4">
            <CardTitle>{s.specs}</CardTitle>
            <CardDescription>{s.specsDescription}</CardDescription>
          </CardHeader>
          <CardContent className="p-6 space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {field("manufacturer", s.manufacturer, text("manufacturer", s.manufacturerPlaceholder))}
              {field("model", s.model, text("model", s.modelPlaceholder))}

              {category === ListingCategory.GPU && (
                <>
                  {field("gpuModel", s.gpuModel, text("gpuModel", s.gpuModelPlaceholder))}
                  {field("vramGb", s.vram, text("vramGb", s.vramPlaceholder, { inputMode: "numeric" }))}
                </>
              )}

              {category === ListingCategory.SERVER && (
                <>
                  {field("cpuModel", e.cpu, text("cpuModel", e.cpuPlaceholder))}
                  {field("ramGb", e.ram, text("ramGb", e.ramPlaceholder, { inputMode: "numeric" }))}
                  {field("storageGb", e.storage, text("storageGb", e.storagePlaceholder, { inputMode: "numeric" }))}
                </>
              )}

              {category === ListingCategory.MEMORY && (
                <>
                  {field("memoryType", e.memoryType, text("memoryType", e.memoryTypePlaceholder))}
                  {field("memoryCapacityGb", e.capacity, text("memoryCapacityGb", e.capacityPlaceholder, { inputMode: "numeric" }))}
                  {field("memorySpeed", e.speed, text("memorySpeed", e.speedPlaceholder, { inputMode: "numeric" }))}
                  {field("formFactor", e.formFactor, text("formFactor", e.formFactorPlaceholder))}
                  {field("ecc", e.ecc, (
                    <Select
                      value={ecc || "unset"}
                      onValueChange={(val) =>
                        form.setValue("ecc", val === "unset" ? "" : (val as "yes" | "no"), { shouldDirty: true })
                      }
                    >
                      <SelectTrigger id="ecc"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="unset">{t.common.notSpecified}</SelectItem>
                        <SelectItem value="yes">{e.eccYes}</SelectItem>
                        <SelectItem value="no">{e.eccNo}</SelectItem>
                      </SelectContent>
                    </Select>
                  ))}
                </>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {field("locationCity", s.city, text("locationCity", s.cityPlaceholder))}
              {field("locationRegion", s.region, text("locationRegion", s.regionPlaceholder))}
              {field("locationCountry", s.country, text("locationCountry", s.countryPlaceholder))}
            </div>

            {field("description", s.descriptionLabel, (
              <Textarea
                id="description"
                className="min-h-[120px] resize-y"
                placeholder={s.descriptionPlaceholder}
                aria-invalid={!!errors.description}
                {...form.register("description")}
              />
            ))}
          </CardContent>
        </Card>

        <Card className="overflow-hidden border-border mb-8">
          <CardHeader className="bg-muted/30 border-b border-border pb-4">
            <CardTitle>{e.photos}</CardTitle>
            <CardDescription>{fmt(e.photosDescription, { max: MAX_LISTING_PHOTOS })}</CardDescription>
          </CardHeader>
          <CardContent className="p-6">
            <PhotoManager photos={photos} setPhotos={setPhotos} disabled={busy} onRetry={retryPhoto} />
            {photosError && <p className="mt-4 text-sm text-destructive" role="alert">{photosError}</p>}
          </CardContent>
        </Card>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
          <Button type="button" variant="outline" disabled={busy} onClick={handleCancel}>
            {t.common.cancel}
          </Button>
          <Button
            variant="accent"
            type="submit"
            size="lg"
            className="font-bold px-8"
            disabled={busy}
          >
            {phase === "saving" ? t.common.saving : phase === "uploading" ? e.uploadingPhotos : e.saveChanges}
          </Button>
        </div>
      </form>
    </PageShell>
  );
}

function PageShell({ title, subtitle, children }: { title?: string; subtitle?: string; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <>
      <PageHeader eyebrow={t.editListing.eyebrow} title={title ?? t.editListing.listing} description={subtitle} />
      <div className="container mx-auto max-w-3xl px-4 py-12">{children}</div>
    </>
  );
}

function Notice({ title, body }: { title: string; body: string }) {
  const { t } = useI18n();
  return (
    <Card className="border-border shadow-sm">
      <CardContent className="p-12 text-center">
        <h1 className="text-lg font-bold mb-2">{title}</h1>
        <p className="text-muted-foreground mb-6">{body}</p>
        <Button asChild variant="outline">
          <Link href="/dashboard">{t.editListing.backToDashboard}</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
