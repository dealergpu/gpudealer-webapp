'use client';

import { useEffect, useRef, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { useI18n } from "@/i18n/client";
import type { Messages } from "@/i18n/messages";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useCreateListing, ListingCategory, ListingCondition, getGetListingsQueryKey, type ApiError } from "@/lib/api";
import { MAX_LISTING_PHOTOS, photoErrorMessage, saveListingPhotos, type PhotoItem } from "@/lib/listing-photos";
import { PhotoManager } from "@/components/listing/PhotoManager";
import { fmt } from "@/i18n/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { PageHeader } from "@/components/layout/PageHeader";

const makeListingSchema = (m: Messages["sell"]) => z.object({
  title: z.string().min(5, m.titleMin),
  category: z.nativeEnum(ListingCategory),
  manufacturer: z.string().optional(),
  model: z.string().optional(),
  gpuModel: z.string().optional(),
  // Kept as a string: z.coerce.number() would turn an empty input into 0,
  // which the API rejects (vramGb must be > 0 when present).
  vramGb: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || (/^\d+$/.test(v) && Number(v) > 0), m.vramPositive),
  quantity: z.coerce.number().min(1, m.quantityMin).default(1),
  condition: z.nativeEnum(ListingCondition),
  price: z.coerce.number().min(1, m.priceMin),
  currency: z.string().default("USD"),
  locationCountry: z.string().optional(),
  locationRegion: z.string().optional(),
  locationCity: z.string().optional(),
  description: z.string().optional(),
});

type ListingFormValues = z.infer<ReturnType<typeof makeListingSchema>>;
type FieldName = keyof ListingFormValues;

const OPTIONAL_TEXT_FIELDS = [
  "manufacturer", "model", "gpuModel", "locationCountry", "locationRegion", "locationCity", "description",
] as const;

/** `error.fields` values may be a message or a list of messages. */
function fieldMessage(value: unknown, fallback: string): string {
  if (Array.isArray(value)) return value.map(String).join(" ");
  return typeof value === "string" ? value : fallback;
}

export function SellForm() {
  const router = useRouter();
  const { t } = useI18n();
  const m = t.sell;
  const [listingSchema] = useState(() => makeListingSchema(m));
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const createListing = useCreateListing();
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  // "creating" → POST /listings; "uploading" → photos; "done" → navigating away.
  // Once the listing exists the form stays locked, so it can't be created twice.
  const [phase, setPhase] = useState<"idle" | "creating" | "uploading" | "done">("idle");
  const busy = phase !== "idle";

  const form = useForm<ListingFormValues>({
    resolver: zodResolver(listingSchema),
    // We scroll to the first error ourselves (see below) so it isn't left
    // off-screen or under the sticky navbar.
    shouldFocusError: false,
    defaultValues: {
      category: ListingCategory.GPU,
      condition: ListingCondition.USED,
      quantity: 1,
      currency: "USD",
    },
  });
  const currentCategory = useWatch({ control: form.control, name: "category" });
  const condition = useWatch({ control: form.control, name: "condition" });

  const { errors } = form.formState;

  // Bumped whenever validation fails (client-side or from the API); the effect
  // runs after the error messages have rendered and brings the first one into view.
  const formRef = useRef<HTMLFormElement>(null);
  const [errorScrollTick, setErrorScrollTick] = useState(0);
  useEffect(() => {
    if (errorScrollTick === 0) return;
    const message = formRef.current?.querySelector("[data-field-error]");
    const field = message?.parentElement;
    if (!field) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    field.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
    field.querySelector<HTMLElement>("input, textarea, button")?.focus({ preventScroll: true });
  }, [errorScrollTick]);
  const scrollToFirstError = () => setErrorScrollTick((n) => n + 1);

  /** Shows the API's per-field validation messages under the matching inputs. */
  const applyServerErrors = (error: ApiError) => {
    const fields = (error.data as { error?: { fields?: Record<string, unknown> } } | null)?.error?.fields;
    let applied = false;
    for (const [key, value] of Object.entries(fields ?? {})) {
      const name = key as FieldName;
      if (!(name in listingSchema.shape)) continue;
      form.setError(name, { message: fieldMessage(value, m.invalidValue) });
      applied = true;
    }
    return applied;
  };

  const onSubmit = async (data: ListingFormValues) => {
    if (busy) return;
    const { vramGb, ...rest } = data;
    const isGpu = rest.category === ListingCategory.GPU;
    const body = { ...rest };
    // Don't send blank optional fields, or GPU-only fields for other categories.
    for (const name of OPTIONAL_TEXT_FIELDS) {
      const value = body[name]?.trim();
      if (value) body[name] = value;
      else delete body[name];
    }
    if (!isGpu) delete body.gpuModel;

    // 1. Create the listing (photos are added afterwards, through the API).
    setPhase("creating");
    let listingId: string;
    try {
      const created = await createListing.mutateAsync({
        data: { ...body, vramGb: isGpu && vramGb ? Number(vramGb) : undefined },
      });
      listingId = created.data.id;
    } catch (err) {
      setPhase("idle");
      const error = err as ApiError;
      const hasFieldErrors = error.status === 400 && applyServerErrors(error);
      if (hasFieldErrors) scrollToFirstError();
      toast({
        title: m.errorTitle,
        description: hasFieldErrors ? m.fixFields : m.createFailed,
        variant: "destructive",
      });
      return;
    }

    // 2. Upload staged photos. The listing already exists as a DRAFT, so a
    // failure here must not let the user resubmit (that would duplicate it):
    // send them to its edit page to retry the photos instead.
    let photoError: unknown = null;
    if (photos.length > 0) {
      setPhase("uploading");
      setPhotos((prev) => prev.map((p) => (p.kind === "existing" ? p : { ...p, uploading: true, error: undefined })));
      const result = await saveListingPhotos(listingId, photos, { fallbackError: t.photos.uploadFailed });
      setPhotos(result.photos);
      photoError = result.error;
    }

    setPhase("done");
    queryClient.invalidateQueries({ queryKey: getGetListingsQueryKey() });
    if (photoError) {
      toast({
        title: m.photosFailedTitle,
        description: fmt(m.photosFailedBody, { message: photoErrorMessage(photoError, t.photos.uploadFailed) }),
        variant: "destructive",
      });
      router.push(`/listing/${listingId}/edit`);
      return;
    }
    toast({ title: m.createdTitle, description: m.createdBody });
    // New listings start as DRAFT, which the public (unauthenticated,
    // server-rendered) detail page can't see — send the seller to
    // their dashboard, where drafts are listed and can be submitted.
    router.push("/dashboard");
  };

  return (
    <>
      <PageHeader
        eyebrow={m.eyebrow}
        title={<>{m.titleStart} <em>{m.titleEm}</em></>}
        description={m.description}
      />
      <div className="container mx-auto max-w-3xl px-4 py-12">
      <form ref={formRef} noValidate onSubmit={form.handleSubmit(onSubmit, scrollToFirstError)}>
        <Card className="overflow-hidden border-border mb-6">
          <CardHeader className="bg-muted/30 border-b border-border pb-4">
            <CardTitle>{m.basicInfo}</CardTitle>
            <CardDescription>{m.basicInfoDescription}</CardDescription>
          </CardHeader>
          <CardContent className="p-6 space-y-6">

            <div className="space-y-2">
              <Label htmlFor="title" className="font-semibold">{m.listingTitle} <span className="text-destructive">*</span></Label>
              <Input
                id="title"
                placeholder={m.listingTitlePlaceholder}
                {...form.register("title")}
              />
              {errors.title && (
                <p data-field-error className="text-sm text-destructive">{errors.title.message}</p>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <Label htmlFor="category" className="font-semibold">{m.category} <span className="text-destructive">*</span></Label>
                <Select
                  value={currentCategory}
                  onValueChange={(val) => form.setValue("category", val as ListingCategory)}
                >
                  <SelectTrigger id="category">
                    <SelectValue placeholder={t.categoryOptions.placeholder} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ListingCategory.GPU}>{t.categoryOptions.GPU}</SelectItem>
                    <SelectItem value={ListingCategory.SERVER}>{t.categoryOptions.SERVER}</SelectItem>
                    <SelectItem value={ListingCategory.MEMORY}>{t.categoryOptions.MEMORY}</SelectItem>
                    <SelectItem value={ListingCategory.OTHER}>{t.categoryOptions.OTHER}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="condition" className="font-semibold">{m.condition} <span className="text-destructive">*</span></Label>
                <Select
                  value={condition}
                  onValueChange={(val) => form.setValue("condition", val as ListingCondition)}
                >
                  <SelectTrigger id="condition">
                    <SelectValue placeholder={m.conditionPlaceholder} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ListingCondition.NEW}>{m.conditionNew}</SelectItem>
                    <SelectItem value={ListingCondition.USED}>{m.conditionUsed}</SelectItem>
                    <SelectItem value={ListingCondition.REFURBISHED}>{m.conditionRefurbished}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="price" className="font-semibold">{m.askingPrice} <span className="text-destructive">*</span></Label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
                  <Input
                    id="price"
                    type="number"
                    className="pl-7 font-mono"
                    placeholder="0.00"
                    {...form.register("price")}
                  />
                </div>
                {errors.price && (
                  <p data-field-error className="text-sm text-destructive">{errors.price.message}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="quantity" className="font-semibold">{m.quantity} <span className="text-destructive">*</span></Label>
                <Input
                  id="quantity"
                  type="number"
                  {...form.register("quantity")}
                />
                {errors.quantity && (
                  <p data-field-error className="text-sm text-destructive">{errors.quantity.message}</p>
                )}
              </div>
            </div>

          </CardContent>
        </Card>

        <Card className="overflow-hidden border-border mb-6">
          <CardHeader className="bg-muted/30 border-b border-border pb-4">
            <CardTitle>{m.specs}</CardTitle>
            <CardDescription>{m.specsDescription}</CardDescription>
          </CardHeader>
          <CardContent className="p-6 space-y-6">

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <Label htmlFor="manufacturer">{m.manufacturer}</Label>
                <Input
                  id="manufacturer"
                  placeholder={m.manufacturerPlaceholder}
                  {...form.register("manufacturer")}
                />
                {errors.manufacturer && (
                  <p data-field-error className="text-sm text-destructive">{errors.manufacturer.message}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="model">{m.model}</Label>
                <Input
                  id="model"
                  placeholder={m.modelPlaceholder}
                  {...form.register("model")}
                />
                {errors.model && (
                  <p data-field-error className="text-sm text-destructive">{errors.model.message}</p>
                )}
              </div>

              {currentCategory === ListingCategory.GPU && (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="gpuModel">{m.gpuModel}</Label>
                    <Input
                      id="gpuModel"
                      placeholder={m.gpuModelPlaceholder}
                      {...form.register("gpuModel")}
                    />
                    {errors.gpuModel && (
                      <p data-field-error className="text-sm text-destructive">{errors.gpuModel.message}</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="vramGb">{m.vram}</Label>
                    <Input
                      id="vramGb"
                      type="number"
                      placeholder={m.vramPlaceholder}
                      min={1}
                      aria-invalid={!!errors.vramGb}
                      {...form.register("vramGb")}
                    />
                    {errors.vramGb && (
                      <p data-field-error className="text-sm text-destructive">{errors.vramGb.message}</p>
                    )}
                  </div>
                </>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="space-y-2">
                <Label htmlFor="locationCity">{m.city} <span className="text-muted-foreground font-normal text-xs ml-1">{t.common.optional}</span></Label>
                <Input
                  id="locationCity"
                  placeholder={m.cityPlaceholder}
                  {...form.register("locationCity")}
                />
                {errors.locationCity && (
                  <p data-field-error className="text-sm text-destructive">{errors.locationCity.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="locationRegion">{m.region} <span className="text-muted-foreground font-normal text-xs ml-1">{t.common.optional}</span></Label>
                <Input
                  id="locationRegion"
                  placeholder={m.regionPlaceholder}
                  {...form.register("locationRegion")}
                />
                {errors.locationRegion && (
                  <p data-field-error className="text-sm text-destructive">{errors.locationRegion.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="locationCountry">{m.country} <span className="text-muted-foreground font-normal text-xs ml-1">{t.common.optional}</span></Label>
                <Input
                  id="locationCountry"
                  placeholder={m.countryPlaceholder}
                  {...form.register("locationCountry")}
                />
                {errors.locationCountry && (
                  <p data-field-error className="text-sm text-destructive">{errors.locationCountry.message}</p>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="description">{m.descriptionLabel}</Label>
              <textarea
                id="description"
                className="flex min-h-[120px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 resize-y"
                placeholder={m.descriptionPlaceholder}
                {...form.register("description")}
              />
              {errors.description && (
                <p data-field-error className="text-sm text-destructive">{errors.description.message}</p>
              )}
            </div>

          </CardContent>
        </Card>

        <Card className="overflow-hidden border-border mb-8">
          <CardHeader className="bg-muted/30 border-b border-border pb-4">
            <CardTitle>
              {m.photos} <span className="text-muted-foreground font-normal text-xs ml-1">{t.common.optional}</span>
            </CardTitle>
            <CardDescription>{fmt(m.photosDescription, { max: MAX_LISTING_PHOTOS })}</CardDescription>
          </CardHeader>
          <CardContent className="p-6">
            <PhotoManager photos={photos} setPhotos={setPhotos} disabled={busy} />
          </CardContent>
        </Card>

        <div className="flex justify-end gap-4">
          <Button type="button" variant="outline" disabled={busy} onClick={() => router.push("/dashboard")}>
            {t.common.cancel}
          </Button>
          <Button
            variant="accent"
            type="submit"
            size="lg"
            className="font-bold px-8"
            disabled={busy}
          >
            {phase === "creating" ? m.creatingListing : phase === "uploading" ? m.uploadingPhotos : busy ? m.saving : m.save}
          </Button>
        </div>
      </form>
      </div>
    </>
  );
}
