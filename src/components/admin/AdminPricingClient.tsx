'use client';

import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Pencil, Plus } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import {
  AdBillingType,
  AdDurationUnit,
  AdPlanInputCurrency,
  adminCreateAdPlan,
  adminUpdateAdPlacement,
  adminUpdateAdPlan,
  getAdminGetAdPlacementsQueryKey,
  getGetAdPlacementsQueryKey,
  useAdminGetAdPlacements,
  type AdminAdPlacement,
  type AdminAdPlan,
  type AdPlacementUpdate,
  type AdPlanInput,
  type AdPlanUpdate,
} from "@/lib/api";
import { discountPercent, formatAmount, formatPer } from "@/lib/ads";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ToneBadge } from "@/components/ads/CampaignStatus";
import { useAdErrorHandler, type FieldErrors } from "@/components/ads/use-ad-error";
import { AdminError, AdminTitle, NativeSelect, TableShell, TableSkeleton, td, th } from "@/components/admin/AdminShared";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const AMOUNT = /^\d+(\.\d{1,2})?$/;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const PRICE_ID = /^price_\w+$/;

type DialogState =
  | { kind: "plan"; plan: AdminAdPlan }
  | { kind: "newPlan"; placement: AdminAdPlacement }
  | { kind: "placement"; placement: AdminAdPlacement }
  | null;

type Values = Record<string, string | boolean>;

function TextField({
  id,
  label,
  value,
  onChange,
  error,
  hint,
  type = "text",
  multiline,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  type?: string;
  multiline?: boolean;
}) {
  const Field = multiline ? Textarea : Input;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Field
        id={id}
        type={multiline ? undefined : type}
        value={value}
        onChange={(e: React.ChangeEvent<HTMLInputElement & HTMLTextAreaElement>) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${id}-msg` : undefined}
        rows={multiline ? 2 : undefined}
      />
      {(error || hint) && (
        <p id={`${id}-msg`} className={cn("text-xs", error ? "text-destructive" : "text-muted-foreground")}>{error || hint}</p>
      )}
    </div>
  );
}

const str = (v: string | boolean | undefined) => (typeof v === "string" ? v : "");
const optionalInt = (v: string) => (v.trim() === "" ? null : Math.round(Number(v)));

function EditorDialog({ state, onClose }: { state: NonNullable<DialogState>; onClose: () => void }) {
  const { t } = useI18n();
  const p = t.adminAds.pricing;
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const handleError = useAdErrorHandler({ admin: true });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [values, setValues] = useState<Values>((): Values => {
    if (state.kind === "plan") {
      const plan = state.plan;
      return {
        name: plan.name,
        description: plan.description ?? "",
        amount: plan.amount,
        compareAtAmount: plan.compareAtAmount ?? "",
        stripePriceId: plan.stripePriceId ?? "",
        isActive: plan.isActive,
        sortOrder: String(plan.sortOrder),
      };
    }
    if (state.kind === "newPlan") {
      return {
        name: "",
        slug: "",
        description: "",
        billingType: AdBillingType.ONE_TIME,
        durationUnit: AdDurationUnit.DAY,
        durationCount: "1",
        amount: "",
        compareAtAmount: "",
        currency: AdPlanInputCurrency.USD,
        isActive: true,
        sortOrder: String(state.placement.plans?.length ?? 0),
      };
    }
    const placement = state.placement;
    return {
      name: placement.name,
      description: placement.description ?? "",
      pageType: placement.pageType,
      recommendedWidth: placement.recommendedWidth?.toString() ?? "",
      recommendedHeight: placement.recommendedHeight?.toString() ?? "",
      maxActiveAds: placement.maxActiveAds?.toString() ?? "",
      isActive: placement.isActive,
      sortOrder: String(placement.sortOrder),
    };
  });
  const set = (key: string) => (value: string | boolean) => {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => ({ ...e, [key]: "" }));
  };

  const validate = (): FieldErrors => {
    const next: FieldErrors = {};
    if (!str(values.name).trim()) next.name = t.common.required;
    if (state.kind !== "placement") {
      if (!AMOUNT.test(str(values.amount)) || Number(values.amount) <= 0) next.amount = p.amountInvalid;
      if (str(values.compareAtAmount) && !AMOUNT.test(str(values.compareAtAmount))) next.compareAtAmount = p.amountInvalid;
    }
    if (state.kind === "plan" && str(values.stripePriceId) && !PRICE_ID.test(str(values.stripePriceId))) next.stripePriceId = p.priceIdInvalid;
    if (state.kind === "newPlan") {
      if (!SLUG.test(str(values.slug))) next.slug = p.slugInvalid;
      const count = Number(values.durationCount);
      if (!Number.isInteger(count) || count < 1 || count > 12) next.durationCount = p.durationInvalid;
    }
    if (state.kind === "placement" && !/^[A-Z][A-Z0-9_]*$/.test(str(values.pageType))) next.pageType = p.pageTypeInvalid;
    for (const key of ["sortOrder", "recommendedWidth", "recommendedHeight", "maxActiveAds"]) {
      const value = str(values[key]);
      if (value && (!/^\d+$/.test(value))) next[key] = p.integerInvalid;
    }
    return next;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const invalid = validate();
    if (Object.values(invalid).some(Boolean)) {
      setErrors(invalid);
      return;
    }
    setSaving(true);
    try {
      if (state.kind === "plan") {
        const body: AdPlanUpdate = {
          name: str(values.name).trim(),
          description: str(values.description).trim() || null,
          amount: str(values.amount),
          compareAtAmount: str(values.compareAtAmount) || null,
          stripePriceId: str(values.stripePriceId).trim() || null,
          isActive: values.isActive === true,
          sortOrder: Number(values.sortOrder || 0),
        };
        await adminUpdateAdPlan(state.plan.id, body);
      } else if (state.kind === "newPlan") {
        const body: AdPlanInput = {
          placementId: state.placement.id,
          name: str(values.name).trim(),
          slug: str(values.slug),
          billingType: values.billingType as AdBillingType,
          durationUnit: values.durationUnit as AdDurationUnit,
          durationCount: Number(values.durationCount),
          amount: str(values.amount),
          currency: values.currency as AdPlanInputCurrency,
          isActive: values.isActive === true,
          sortOrder: Number(values.sortOrder || 0),
          ...(str(values.description).trim() ? { description: str(values.description).trim() } : {}),
          ...(str(values.compareAtAmount) ? { compareAtAmount: str(values.compareAtAmount) } : {}),
        };
        await adminCreateAdPlan(body);
      } else {
        const body: AdPlacementUpdate = {
          name: str(values.name).trim(),
          description: str(values.description).trim() || null,
          pageType: str(values.pageType),
          recommendedWidth: optionalInt(str(values.recommendedWidth)),
          recommendedHeight: optionalInt(str(values.recommendedHeight)),
          maxActiveAds: optionalInt(str(values.maxActiveAds)),
          isActive: values.isActive === true,
          sortOrder: Number(values.sortOrder || 0),
        };
        await adminUpdateAdPlacement(state.placement.id, body);
      }
      void queryClient.invalidateQueries({ queryKey: getAdminGetAdPlacementsQueryKey() });
      void queryClient.invalidateQueries({ queryKey: getGetAdPlacementsQueryKey() });
      toast({ title: p.saved });
      onClose();
    } catch (error) {
      const fields = handleError(error);
      if (fields) setErrors(fields);
    } finally {
      setSaving(false);
    }
  };

  const title = state.kind === "plan" ? p.editPlan : state.kind === "newPlan" ? fmt(p.newPlanFor, { name: state.placement.name }) : p.editPlacement;
  const field = (key: string, label: string, extra: Partial<React.ComponentProps<typeof TextField>> = {}) => (
    <TextField id={`pricing-${key}`} label={label} value={str(values[key])} onChange={set(key)} error={errors[key]} {...extra} />
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={submit} noValidate className="space-y-4">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>
              {state.kind === "plan" ? p.editPlanHint : state.kind === "newPlan" ? p.newPlanHint : fmt(p.placementKey, { key: state.placement.key })}
            </DialogDescription>
          </DialogHeader>

          {field("name", p.name)}
          {state.kind === "newPlan" && field("slug", p.slug, { hint: p.slugHint })}
          {field("description", p.description, { multiline: true })}

          {state.kind === "newPlan" && (
            <div className="grid grid-cols-2 gap-3">
              <NativeSelect
                id="pricing-billingType"
                label={p.billingType}
                value={str(values.billingType)}
                onChange={set("billingType")}
                options={[
                  { value: AdBillingType.ONE_TIME, label: t.ads.oneTimeGroup },
                  { value: AdBillingType.SUBSCRIPTION, label: t.ads.subscriptionGroup },
                ]}
              />
              <NativeSelect
                id="pricing-currency"
                label={p.currency}
                value={str(values.currency)}
                onChange={set("currency")}
                options={Object.values(AdPlanInputCurrency).map((c) => ({ value: c, label: c }))}
              />
              <NativeSelect
                id="pricing-durationUnit"
                label={p.durationUnit}
                value={str(values.durationUnit)}
                onChange={set("durationUnit")}
                options={Object.values(AdDurationUnit).map((u) => ({ value: u, label: t.ads.units[u].per }))}
              />
              {field("durationCount", p.durationCount, { type: "number" })}
            </div>
          )}

          {state.kind !== "placement" && (
            <div className="grid grid-cols-2 gap-3">
              {field("amount", p.amount, { hint: state.kind === "plan" ? p.amountHint : undefined })}
              {field("compareAtAmount", p.compareAt)}
            </div>
          )}
          {state.kind === "plan" && field("stripePriceId", p.stripePriceId, { hint: p.stripePriceIdHint })}

          {state.kind === "placement" && (
            <>
              {field("pageType", p.pageType)}
              <div className="grid grid-cols-2 gap-3">
                {field("recommendedWidth", p.width, { type: "number" })}
                {field("recommendedHeight", p.height, { type: "number" })}
              </div>
              {field("maxActiveAds", p.maxActiveAds, { type: "number", hint: p.maxActiveAdsHint })}
            </>
          )}

          <div className="grid grid-cols-2 items-end gap-3">
            {field("sortOrder", p.sortOrder, { type: "number" })}
            <div className="flex h-10 items-center gap-2">
              <Switch id="pricing-active" checked={values.isActive === true} onCheckedChange={set("isActive")} />
              <Label htmlFor="pricing-active">{p.active}</Label>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>{t.common.cancel}</Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {t.common.save}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AdminPricingClient() {
  const { t, intl } = useI18n();
  const p = t.adminAds.pricing;
  const { data, isLoading, error, refetch } = useAdminGetAdPlacements();
  const [dialog, setDialog] = useState<DialogState>(null);

  return (
    <div className="space-y-8">
      <AdminTitle title={p.title} description={p.description} />
      {isLoading ? (
        <TableSkeleton />
      ) : error || !data ? (
        <AdminError error={error} onRetry={() => refetch()} />
      ) : (
        data.data.map((placement) => (
          <section key={placement.id} className="rounded-3xl border border-border bg-card p-6" aria-labelledby={`pl-${placement.id}`}>
            <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 id={`pl-${placement.id}`} className="font-display text-3xl leading-none">{placement.name}</h3>
                  <ToneBadge tone={placement.isActive ? "green" : "neutral"}>{placement.isActive ? p.active : p.inactive}</ToneBadge>
                </div>
                <p className="mt-2 font-mono text-xs text-muted-foreground">
                  {placement.key} · {placement.pageType}
                  {placement.recommendedWidth && placement.recommendedHeight && ` · ${placement.recommendedWidth}×${placement.recommendedHeight}`}
                  {` · ${placement.maxActiveAds == null ? p.unlimited : fmt(p.maxAds, { count: placement.maxActiveAds })}`}
                </p>
                {placement.description && <p className="mt-1 text-sm text-muted-foreground">{placement.description}</p>}
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setDialog({ kind: "placement", placement })}>
                  <Pencil className="h-4 w-4" /> {p.editPlacement}
                </Button>
                <Button size="sm" onClick={() => setDialog({ kind: "newPlan", placement })}>
                  <Plus className="h-4 w-4" /> {p.newPlan}
                </Button>
              </div>
            </div>

            {(placement.plans ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">{p.noPlans}</p>
            ) : (
              <TableShell minWidth={820}>
                <thead>
                  <tr>
                    <th scope="col" className={th}>{p.name}</th>
                    <th scope="col" className={th}>{p.billingType}</th>
                    <th scope="col" className={cn(th, "text-right")}>{p.amount}</th>
                    <th scope="col" className={cn(th, "text-right")}>{p.compareAt}</th>
                    <th scope="col" className={th}>{p.stripePriceId}</th>
                    <th scope="col" className={cn(th, "text-right")}>{p.sortOrder}</th>
                    <th scope="col" className={th}>{p.status}</th>
                    <th scope="col" className={th}><span className="sr-only">{t.common.edit}</span></th>
                  </tr>
                </thead>
                <tbody>
                  {[...(placement.plans ?? [])].sort((a, b) => a.sortOrder - b.sortOrder).map((plan) => {
                    const off = discountPercent(plan.amount, plan.compareAtAmount);
                    return (
                      <tr key={plan.id} className={cn(!plan.isActive && "text-muted-foreground")}>
                        <td className={td}>
                          <p className="font-medium">{plan.name}</p>
                          <p className="font-mono text-xs text-muted-foreground">{plan.slug}</p>
                        </td>
                        <td className={td}>{plan.billingType === AdBillingType.SUBSCRIPTION ? t.ads.subscriptionGroup : t.ads.oneTimeGroup}</td>
                        <td className={cn(td, "text-right font-mono tabular-nums")}>
                          {formatAmount(plan.amount, plan.currency, intl)}
                          <span className="text-muted-foreground"> / {formatPer(t.ads.units, plan.durationUnit, plan.durationCount)}</span>
                        </td>
                        <td className={cn(td, "text-right font-mono tabular-nums")}>
                          {plan.compareAtAmount ? formatAmount(plan.compareAtAmount, plan.currency, intl) : "—"}
                          {off != null && <span className="ml-1 text-xs text-accent">−{off}%</span>}
                        </td>
                        <td className={cn(td, "font-mono text-xs")}>{plan.stripePriceId ?? "—"}</td>
                        <td className={cn(td, "text-right tabular-nums")}>{plan.sortOrder}</td>
                        <td className={td}>
                          <ToneBadge tone={plan.isActive ? "green" : "neutral"}>{plan.isActive ? p.active : p.inactive}</ToneBadge>
                        </td>
                        <td className={cn(td, "text-right")}>
                          <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: "plan", plan })} aria-label={fmt(p.editPlanNamed, { name: plan.name })}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </TableShell>
            )}
          </section>
        ))
      )}
      {dialog && <EditorDialog key={JSON.stringify(dialog.kind)} state={dialog} onClose={() => setDialog(null)} />}
    </div>
  );
}
