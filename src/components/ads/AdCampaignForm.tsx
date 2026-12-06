'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ImageUp, Loader2, Minus, Monitor, Plus, Smartphone } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import {
  AdBillingType,
  createAdCampaign,
  createAdCheckout,
  getGetMyAdCampaignQueryKey,
  getGetMyAdCampaignsQueryKey,
  updateAdCampaign,
  useGetAdPlacements,
  type AdCampaign,
  type AdCampaignInput,
  type AdCampaignUpdate,
  type AdPlacement,
  type AdPlan,
} from "@/lib/api";
import {
  AD_LIMITS,
  addDays,
  campaignReturnUrls,
  domainOf,
  editSendsToReview,
  PLACEMENT_HOMEPAGE,
  formatAmount,
  formatCents,
  formatDuration,
  isoDay,
  isUnpaid,
  toCents,
  type AdCreativeContent,
} from "@/lib/ads";
import { useAuth } from "@/lib/auth-context";
import { createClientSafely } from "@/lib/supabase/client";
import { removeListingPhotos } from "@/lib/supabase/listing-photos";
import { ACCEPTED_AD_PHOTO_TYPES, uploadAdPhoto, validateAdPhoto } from "@/lib/supabase/ad-photos";
import { AdCreative, type AdLayout } from "@/components/ads/AdCreative";
import { PlanOptions, PlanPrice } from "@/components/ads/PlanPicker";
import { useAdErrorHandler, type FieldErrors } from "@/components/ads/use-ad-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

type Mode = { kind: "create"; initialPlanId?: string } | { kind: "edit"; campaign: AdCampaign };

type Creative = {
  headline: string;
  title: string;
  description: string;
  ctaLabel: string;
  destinationUrl: string;
  altText: string;
};

const CREATIVE_KEYS = ["headline", "title", "description", "ctaLabel", "destinationUrl", "altText"] as const;
const OPTIONAL_KEYS = new Set<keyof Creative>(["description", "ctaLabel", "altText"]);
// An image this far off the slot's shape will be cropped noticeably.
const ASPECT_TOLERANCE = 0.25;

function Section({ step, title, description, children }: { step: number; title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-3xl border border-border bg-card p-6 md:p-8">
      <div className="mb-6">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">{String(step).padStart(2, "0")}</p>
        <h2 className="mt-1 font-display text-3xl leading-none">{title}</h2>
        {description && <p className="mt-2 text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-sm text-destructive">
      {message}
    </p>
  );
}

function Counter({ length, max }: { length: number; max: number }) {
  return (
    <span className={cn("font-mono text-[11px] tabular-nums", length > max ? "text-destructive" : "text-muted-foreground")}>
      {length}/{max}
    </span>
  );
}

function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port;
  } catch {
    return false;
  }
}

const startDateToIso = (day: string) => new Date(`${day}T00:00:00`).toISOString();

export function AdCampaignForm({ mode }: { mode: Mode }) {
  const { t, locale, intl } = useI18n();
  const f = t.ads.form;
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { user } = useAuth();
  const handleError = useAdErrorHandler();
  const [supabase] = useState(createClientSafely);

  const campaign = mode.kind === "edit" ? mode.campaign : null;
  const planEditable = !campaign || isUnpaid(campaign.status);
  const startEditable = !campaign || campaign.startsAt == null;

  const placementsQuery = useGetAdPlacements();
  const placements = useMemo(() => placementsQuery.data?.data ?? [], [placementsQuery.data]);

  const [planId, setPlanId] = useState<string | null>(campaign?.planId ?? (mode.kind === "create" ? mode.initialPlanId ?? null : null));
  const [placementKey, setPlacementKey] = useState<string | null>(campaign?.placement.key ?? null);
  const [periods, setPeriods] = useState(campaign?.periods ?? 1);
  const [creative, setCreative] = useState<Creative>({
    headline: campaign?.headline ?? "",
    title: campaign?.title ?? "",
    description: campaign?.description ?? "",
    ctaLabel: campaign?.ctaLabel ?? "",
    destinationUrl: campaign?.destinationUrl ?? "",
    altText: campaign?.altText ?? "",
  });
  const [imageUrl, setImageUrl] = useState<string | null>(campaign?.backgroundImageUrl ?? null);
  const [imageRatio, setImageRatio] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [startDay, setStartDay] = useState(campaign?.requestedStartAt ? campaign.requestedStartAt.slice(0, 10) : "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [confirmReview, setConfirmReview] = useState(false);
  const [layout, setLayout] = useState<Exclude<AdLayout, "responsive">>("desktop");
  // Files uploaded in this session; the ones not saved are cleaned up after saving.
  const uploadedPaths = useRef<{ path: string; url: string }[]>([]);

  // Once placements load: resolve the placement of a preselected (?plan=) plan,
  // or default to the first placement.
  const placementOfPlan = (id: string | null) => placements.find((p) => p.plans.some((plan) => plan.id === id));
  useEffect(() => {
    if (placementKey || placements.length === 0) return;
    const found = placementOfPlan(planId);
    if (found) {
      setPlacementKey(found.key);
    } else {
      setPlacementKey(placements[0].key);
      setPlanId(placements[0].plans[0]?.id ?? null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placements]);

  const placement: AdPlacement | undefined = placements.find((p) => p.key === placementKey);
  const plan: AdPlan | undefined = placement?.plans.find((p) => p.id === planId);
  const isSubscription = plan ? plan.billingType === AdBillingType.SUBSCRIPTION : campaign?.billingType === AdBillingType.SUBSCRIPTION;
  const effectivePeriods = isSubscription ? 1 : periods;
  const unitCents = toCents(plan?.amount);
  const totalCents = unitCents != null ? unitCents * effectivePeriods : null;
  const recommended = placement?.recommendedWidth && placement.recommendedHeight ? placement.recommendedWidth / placement.recommendedHeight : null;
  const aspectWarning = recommended && imageRatio ? Math.abs(imageRatio / recommended - 1) > ASPECT_TOLERANCE : false;

  useEffect(() => {
    if (!imageUrl) {
      setImageRatio(null);
      return;
    }
    const img = new Image();
    img.onload = () => setImageRatio(img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : null);
    img.src = imageUrl;
  }, [imageUrl]);

  const choosePlacement = (key: string) => {
    if (!planEditable || key === placementKey) return;
    setPlacementKey(key);
    setPlanId(placements.find((p) => p.key === key)?.plans[0]?.id ?? null);
    setErrors((e) => ({ ...e, planId: "" }));
  };

  const setField = (key: keyof Creative, value: string) => {
    setCreative((c) => ({ ...c, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: "" }));
  };

  const onPickImage = async (file: File | undefined) => {
    if (!file) return;
    const invalid = validateAdPhoto(file, { typeNotAllowed: f.imageTypeNotAllowed, tooLarge: f.imageTooLarge });
    if (invalid) {
      setErrors((e) => ({ ...e, backgroundImageUrl: invalid }));
      return;
    }
    if (!supabase || !user) {
      setErrors((e) => ({ ...e, backgroundImageUrl: f.imageUploadFailed }));
      return;
    }
    setUploading(true);
    setErrors((e) => ({ ...e, backgroundImageUrl: "" }));
    try {
      const uploaded = await uploadAdPhoto(supabase, user.id, file);
      uploadedPaths.current.push(uploaded);
      setImageUrl(uploaded.url);
    } catch {
      setErrors((e) => ({ ...e, backgroundImageUrl: f.imageUploadFailed }));
    } finally {
      setUploading(false);
    }
  };

  const validate = (): FieldErrors => {
    const next: FieldErrors = {};
    if (!planId || (planEditable && !plan)) next.planId = f.planRequired;
    if (!isSubscription && (periods < AD_LIMITS.minPeriods || periods > AD_LIMITS.maxPeriods)) {
      next.periods = fmt(f.periodsRange, { min: AD_LIMITS.minPeriods, max: AD_LIMITS.maxPeriods });
    }
    for (const key of CREATIVE_KEYS) {
      const value = creative[key].trim();
      if (!OPTIONAL_KEYS.has(key) && !value) next[key] = t.common.required;
      else if (value.length > AD_LIMITS[key]) next[key] = fmt(f.tooLong, { max: AD_LIMITS[key] });
    }
    if (!next.destinationUrl && !isHttpsUrl(creative.destinationUrl.trim())) next.destinationUrl = f.httpsOnly;
    if (!imageUrl) next.backgroundImageUrl = f.imageRequired;
    if (startDay && startEditable) {
      const start = Date.parse(`${startDay}T00:00:00`);
      if (!Number.isFinite(start) || start > addDays(new Date(), AD_LIMITS.maxStartDays).getTime()) {
        next.requestedStartAt = fmt(f.startTooFar, { days: AD_LIMITS.maxStartDays });
      }
    }
    return next;
  };

  const cleanUpUploads = (keptUrl: string | null) => {
    if (!supabase) return;
    const stale = uploadedPaths.current.filter((u) => u.url !== keptUrl).map((u) => u.path);
    void removeListingPhotos(supabase, stale);
  };

  const showErrors = (fields: FieldErrors) => {
    setErrors(fields);
    requestAnimationFrame(() => document.querySelector("[aria-invalid='true']")?.scrollIntoView({ behavior: "smooth", block: "center" }));
  };

  const create = async () => {
    const body: AdCampaignInput = {
      planId: planId!,
      periods: effectivePeriods,
      headline: creative.headline.trim(),
      title: creative.title.trim(),
      destinationUrl: creative.destinationUrl.trim(),
      backgroundImageUrl: imageUrl!,
      ...(creative.description.trim() ? { description: creative.description.trim() } : {}),
      ...(creative.ctaLabel.trim() ? { ctaLabel: creative.ctaLabel.trim() } : {}),
      ...(creative.altText.trim() ? { altText: creative.altText.trim() } : {}),
      ...(startDay ? { requestedStartAt: startDateToIso(startDay) } : {}),
    };
    let created: AdCampaign;
    try {
      created = (await createAdCampaign(body)).data;
    } catch (error) {
      const fields = handleError(error);
      if (fields) showErrors(fields);
      return;
    }
    cleanUpUploads(created.backgroundImageUrl);
    void queryClient.invalidateQueries({ queryKey: getGetMyAdCampaignsQueryKey() });
    try {
      const { successUrl, cancelUrl } = campaignReturnUrls(created.id, locale);
      const checkout = await createAdCheckout(created.id, { successUrl, cancelUrl });
      window.location.assign(checkout.data.checkoutUrl);
    } catch (error) {
      // The draft is saved — continue from its page (e.g. slot fully booked).
      handleError(error);
      router.push(`/advertise/campaigns/${created.id}`);
    }
  };

  const buildPatch = (): AdCampaignUpdate => {
    if (!campaign) return {};
    const patch: AdCampaignUpdate = {};
    for (const key of CREATIVE_KEYS) {
      const value = creative[key].trim();
      const original = campaign[key] ?? "";
      if (value === original) continue;
      if (OPTIONAL_KEYS.has(key)) (patch as Record<string, string | null>)[key] = value || null;
      else (patch as Record<string, string>)[key] = value;
    }
    if (imageUrl && imageUrl !== campaign.backgroundImageUrl) patch.backgroundImageUrl = imageUrl;
    if (planEditable) {
      if (planId && planId !== campaign.planId) patch.planId = planId;
      if (effectivePeriods !== campaign.periods) patch.periods = effectivePeriods;
    }
    if (startEditable) {
      const original = campaign.requestedStartAt ? campaign.requestedStartAt.slice(0, 10) : "";
      if (startDay !== original) patch.requestedStartAt = startDay ? startDateToIso(startDay) : null;
    }
    return patch;
  };

  const save = async () => {
    if (!campaign) return;
    const patch = buildPatch();
    if (Object.keys(patch).length === 0) {
      router.push(`/advertise/campaigns/${campaign.id}`);
      return;
    }
    try {
      const updated = (await updateAdCampaign(campaign.id, patch)).data;
      cleanUpUploads(updated.backgroundImageUrl);
      queryClient.setQueryData(getGetMyAdCampaignQueryKey(campaign.id), { data: updated });
      void queryClient.invalidateQueries({ queryKey: getGetMyAdCampaignsQueryKey() });
      toast({ title: f.saved });
      router.push(`/advertise/campaigns/${campaign.id}`);
    } catch (error) {
      const fields = handleError(error);
      if (fields) showErrors(fields);
      void queryClient.invalidateQueries({ queryKey: getGetMyAdCampaignQueryKey(campaign.id) });
    }
  };

  const run = async (action: () => Promise<void>) => {
    setSubmitting(true);
    try {
      await action();
    } finally {
      setSubmitting(false);
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (submitting || uploading) return;
    const invalid = validate();
    if (Object.values(invalid).some(Boolean)) {
      showErrors(invalid);
      return;
    }
    if (!campaign) {
      void run(create);
      return;
    }
    const patch = buildPatch();
    const creativeChanged = CREATIVE_KEYS.some((key) => key in patch) || "backgroundImageUrl" in patch;
    if (creativeChanged && editSendsToReview(campaign.status)) setConfirmReview(true);
    else void run(save);
  };

  const preview: AdCreativeContent = {
    headline: creative.headline || f.previewHeadline,
    title: creative.title || f.previewTitle,
    description: creative.description || null,
    ctaLabel: creative.ctaLabel || null,
    altText: creative.altText || null,
    displayDomain: domainOf(creative.destinationUrl) ?? "example.com",
    backgroundImageUrl: imageUrl,
  };

  const inputProps = (key: keyof Creative | "backgroundImageUrl" | "requestedStartAt" | "periods" | "planId") => ({
    "aria-invalid": errors[key] ? (true as const) : undefined,
    "aria-describedby": errors[key] ? `${key}-error` : undefined,
  });

  if (placementsQuery.isLoading) {
    return (
      <div className="space-y-6" aria-busy="true">
        {Array.from({ length: 3 }, (_, i) => <div key={i} className="h-56 animate-pulse rounded-3xl bg-muted" />)}
      </div>
    );
  }
  if (placementsQuery.isError) {
    return (
      <div className="rounded-3xl border border-border bg-card px-6 py-16 text-center">
        <p className="font-display text-3xl">{t.ads.landing.loadFailed}</p>
        <Button variant="outline" className="mt-6" onClick={() => placementsQuery.refetch()}>{t.common.tryAgain}</Button>
      </div>
    );
  }

  const textField = (key: keyof Creative, { multiline = false, type = "text" }: { multiline?: boolean; type?: string } = {}) => {
    const Field = multiline ? Textarea : Input;
    return (
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <Label htmlFor={`ad-${key}`}>
            {f.fields[key]} {OPTIONAL_KEYS.has(key) && <span className="font-normal text-muted-foreground">{t.common.optional}</span>}
          </Label>
          <Counter length={creative[key].length} max={AD_LIMITS[key]} />
        </div>
        <Field
          id={`ad-${key}`}
          type={multiline ? undefined : type}
          value={creative[key]}
          onChange={(e: React.ChangeEvent<HTMLInputElement & HTMLTextAreaElement>) => setField(key, e.target.value)}
          placeholder={f.placeholders[key]}
          maxLength={AD_LIMITS[key] + 50}
          rows={multiline ? 3 : undefined}
          {...inputProps(key)}
        />
        {f.hints[key as keyof typeof f.hints] && <p className="text-xs text-muted-foreground">{f.hints[key as keyof typeof f.hints]}</p>}
        <FieldError id={`${key}-error`} message={errors[key]} />
      </div>
    );
  };

  return (
    // Desktop: builder on the left (40%), preview pinned on the right (60%)
    // so it stays in view while editing. Mobile: preview sits before the buttons.
    <form onSubmit={onSubmit} noValidate className="grid gap-6 lg:grid-cols-5 lg:items-start">
      <div className="min-w-0 space-y-6 lg:col-span-2">
        {/* 1. Slot and plan */}
        <Section step={1} title={f.slotTitle} description={planEditable ? undefined : f.planLocked}>
          <fieldset disabled={!planEditable} className="space-y-6">
            <legend className="sr-only">{f.slotTitle}</legend>
            <div role="radiogroup" aria-label={f.placement} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              {placements.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  role="radio"
                  aria-checked={p.key === placementKey}
                  onClick={() => choosePlacement(p.key)}
                  className={cn(
                    "rounded-2xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60",
                    p.key === placementKey ? "border-foreground bg-foreground/[0.04]" : "border-border hover:border-foreground/30",
                  )}
                >
                  <span className="block font-medium">{p.name}</span>
                  {p.description && <span className="mt-1 block text-xs text-muted-foreground">{p.description}</span>}
                  {!p.isAvailable && <span className="mt-2 block text-xs font-medium text-amber-700">{t.ads.landing.fullyBooked}</span>}
                </button>
              ))}
            </div>

            {planEditable ? (
              placement && <PlanOptions plans={placement.plans} value={planId} onChange={(id) => { setPlanId(id); setErrors((e) => ({ ...e, planId: "" })); }} name="ad-plan" />
            ) : (
              <p className="text-sm">
                <span className="text-muted-foreground">{f.currentPlan}</span> <span className="font-medium">{campaign?.plan.name}</span>
                {campaign && (
                  <span className="ml-2 tabular-nums text-muted-foreground">
                    · {fmt(f.total, { amount: formatAmount(campaign.totalAmount, campaign.currency, intl) })}
                  </span>
                )}
              </p>
            )}
            <FieldError id="planId-error" message={errors.planId} />

            {plan && planEditable && (
              <div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl bg-secondary/50 p-4">
                {isSubscription ? (
                  <p className="text-sm text-muted-foreground">{fmt(f.renews, { unit: t.ads.units[plan.durationUnit].per })}</p>
                ) : (
                  <div className="space-y-1.5">
                    <Label htmlFor="ad-periods">{f.periods}</Label>
                    <div className="flex items-center gap-2">
                      <Button type="button" size="icon" variant="outline" className="h-9 w-9" aria-label={f.fewer} onClick={() => setPeriods((n) => Math.max(AD_LIMITS.minPeriods, n - 1))} disabled={periods <= AD_LIMITS.minPeriods}>
                        <Minus className="h-4 w-4" />
                      </Button>
                      <Input
                        id="ad-periods"
                        type="number"
                        inputMode="numeric"
                        min={AD_LIMITS.minPeriods}
                        max={AD_LIMITS.maxPeriods}
                        value={periods}
                        onChange={(e) => setPeriods(Math.round(Number(e.target.value) || 0))}
                        className="h-9 w-20 text-center"
                        {...inputProps("periods")}
                      />
                      <Button type="button" size="icon" variant="outline" className="h-9 w-9" aria-label={f.more} onClick={() => setPeriods((n) => Math.min(AD_LIMITS.maxPeriods, n + 1))} disabled={periods >= AD_LIMITS.maxPeriods}>
                        <Plus className="h-4 w-4" />
                      </Button>
                      <span className="text-sm text-muted-foreground">
                        = {formatDuration(t.ads.units, plan.durationUnit, plan.durationCount * Math.max(1, periods))}
                      </span>
                    </div>
                    <FieldError id="periods-error" message={errors.periods} />
                  </div>
                )}
                <div className="text-right">
                  <PlanPrice plan={plan} className="justify-end text-sm" />
                  {totalCents != null && (
                    <p className="mt-1 font-display text-3xl leading-none tabular-nums" aria-live="polite">
                      {fmt(f.total, { amount: formatCents(totalCents, plan.currency, intl) })}
                    </p>
                  )}
                </div>
              </div>
            )}
          </fieldset>
        </Section>

        {/* 2. Creative */}
        <Section step={2} title={f.creativeTitle} description={f.creativeHint}>
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            {textField("headline")}
            {textField("title")}
            <div className="md:col-span-2 lg:col-span-1 xl:col-span-2">{textField("description", { multiline: true })}</div>
            {textField("ctaLabel")}
            {textField("destinationUrl", { type: "url" })}
          </div>
        </Section>

        {/* 3. Background image */}
        <Section
          step={3}
          title={f.imageTitle}
          description={
            placement?.recommendedWidth && placement.recommendedHeight
              ? fmt(f.imageHint, { width: placement.recommendedWidth, height: placement.recommendedHeight })
              : f.imageHintNoSize
          }
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-4">
              <label
                className={cn(
                  "inline-flex cursor-pointer items-center gap-2 rounded-full border border-foreground/15 px-5 py-2 text-sm font-medium transition-colors hover:border-foreground/30 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                  uploading && "pointer-events-none opacity-60",
                )}
              >
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageUp className="h-4 w-4" />}
                {uploading ? f.uploading : imageUrl ? f.replaceImage : f.chooseImage}
                <input
                  type="file"
                  accept={ACCEPTED_AD_PHOTO_TYPES}
                  className="sr-only"
                  disabled={uploading}
                  onChange={(e) => {
                    void onPickImage(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                  {...inputProps("backgroundImageUrl")}
                />
              </label>
              <p className="text-xs text-muted-foreground">{f.imageTypes}</p>
            </div>
            {imageUrl && (
              <img src={imageUrl} alt="" className="max-h-40 rounded-xl border border-border object-cover" />
            )}
            {aspectWarning && placement && (
              <p className="flex items-start gap-2 text-sm text-amber-700">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                {fmt(f.aspectWarning, { width: placement.recommendedWidth ?? 0, height: placement.recommendedHeight ?? 0 })}
              </p>
            )}
            <FieldError id="backgroundImageUrl-error" message={errors.backgroundImageUrl} />
            {textField("altText")}
          </div>
        </Section>

        {/* 4. Start date */}
        <Section step={4} title={f.startTitle} description={f.startHint}>
          <div className="max-w-xs space-y-1.5">
            <Label htmlFor="ad-start">
              {f.startLabel} <span className="font-normal text-muted-foreground">{t.common.optional}</span>
            </Label>
            <Input
              id="ad-start"
              type="date"
              value={startDay}
              min={isoDay(new Date())}
              max={isoDay(addDays(new Date(), AD_LIMITS.maxStartDays))}
              onChange={(e) => setStartDay(e.target.value)}
              disabled={!startEditable}
              {...inputProps("requestedStartAt")}
            />
            {!startEditable && <p className="text-xs text-muted-foreground">{f.startLocked}</p>}
            <FieldError id="requestedStartAt-error" message={errors.requestedStartAt} />
          </div>
        </Section>
      </div>

      <div className="min-w-0 lg:sticky lg:top-24 lg:col-span-3 lg:col-start-3 lg:row-span-2 lg:row-start-1 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto">
        {/* 5. Live preview — the real component, without tracking */}
        <Section step={5} title={f.previewTitleSection} description={f.previewHint}>
          <div className="mb-4 inline-flex rounded-full border border-border p-1" role="group" aria-label={f.previewDevice}>
            {(["desktop", "mobile"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={layout === value}
                onClick={() => setLayout(value)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                  layout === value ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {value === "desktop" ? <Monitor className="h-3.5 w-3.5" /> : <Smartphone className="h-3.5 w-3.5" />}
                {value === "desktop" ? f.previewDesktop : f.previewMobile}
              </button>
            ))}
          </div>
          {placement && (
            <div className={cn(layout === "mobile" ? "max-w-[390px]" : placement.key === PLACEMENT_HOMEPAGE ? "w-full" : "max-w-[300px]")}>
              <AdCreative
                placementKey={placement.key}
                ad={preview}
                layout={layout}
                ratio={{ width: placement.recommendedWidth, height: placement.recommendedHeight }}
              />
            </div>
          )}
        </Section>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 lg:col-span-2">
        <Button asChild variant="ghost">
          <Link href={campaign ? `/advertise/campaigns/${campaign.id}` : "/advertise"}>{t.common.cancel}</Link>
        </Button>
        <Button type="submit" variant="accent" size="lg" disabled={submitting || uploading}>
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          {campaign ? f.saveChanges : f.continueToPayment}
        </Button>
      </div>

      <AlertDialog open={confirmReview} onOpenChange={setConfirmReview}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{f.reviewConfirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {f.reviewConfirmBody}
              {campaign?.status === "PAUSED" && campaign.pauseSource === "ADVERTISER" && <> {f.reviewConfirmPaused}</>}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmReview(false);
                void run(save);
              }}
            >
              {f.saveAndSubmit}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}
