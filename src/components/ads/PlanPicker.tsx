'use client';

import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { AdBillingType, type AdPlan } from "@/lib/api";
import { discountPercent, formatAmount, formatPer } from "@/lib/ads";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** "$350 / week", with the struck-through "was" price and "20% off" when set. */
export function PlanPrice({ plan, className }: { plan: AdPlan; className?: string }) {
  const { t, intl } = useI18n();
  const off = discountPercent(plan.amount, plan.compareAtAmount);
  return (
    <span className={cn("flex flex-wrap items-baseline gap-x-2 gap-y-1", className)}>
      <span className="font-semibold tabular-nums">
        {formatAmount(plan.amount, plan.currency, intl)}
        <span className="font-normal text-muted-foreground"> / {formatPer(t.ads.units, plan.durationUnit, plan.durationCount)}</span>
      </span>
      {off != null && (
        <>
          <s className="text-xs text-muted-foreground tabular-nums">{formatAmount(plan.compareAtAmount, plan.currency, intl)}</s>
          <span className="rounded-full bg-accent/10 px-2 py-0.5 text-[11px] font-medium text-accent">{fmt(t.ads.percentOff, { percent: off })}</span>
        </>
      )}
    </span>
  );
}

/**
 * Selectable plan cards for one placement, grouped one-time / subscription.
 * Used on /advertise (with a "Book this slot" link) and in the create form.
 */
export function PlanOptions({
  plans,
  value,
  onChange,
  name,
  disabled,
}: {
  plans: AdPlan[];
  value: string | null;
  onChange: (planId: string) => void;
  name: string;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const groups = [
    { type: AdBillingType.ONE_TIME, title: t.ads.oneTimeGroup, hint: t.ads.oneTimeHint },
    { type: AdBillingType.SUBSCRIPTION, title: t.ads.subscriptionGroup, hint: t.ads.subscriptionHint },
  ]
    .map((group) => ({ ...group, plans: plans.filter((plan) => plan.billingType === group.type) }))
    .filter((group) => group.plans.length > 0);

  return (
    <div className="space-y-5">
      {groups.map((group) => (
        <fieldset key={group.type} disabled={disabled}>
          <legend className="mb-1 text-sm font-semibold">{group.title}</legend>
          <p className="mb-3 text-xs text-muted-foreground">{group.hint}</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            {group.plans.map((plan) => {
              const selected = plan.id === value;
              return (
                <label
                  key={plan.id}
                  className={cn(
                    "flex cursor-pointer flex-col gap-1 rounded-2xl border p-4 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                    selected ? "border-foreground bg-foreground/[0.04]" : "border-border hover:border-foreground/30",
                    disabled && "cursor-not-allowed opacity-60",
                  )}
                >
                  <input
                    type="radio"
                    name={name}
                    value={plan.id}
                    checked={selected}
                    onChange={() => onChange(plan.id)}
                    className="sr-only"
                  />
                  <span className="text-sm font-medium">{plan.name}</span>
                  <PlanPrice plan={plan} className="text-sm" />
                  {plan.description && <span className="text-xs text-muted-foreground">{plan.description}</span>}
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

/** /advertise: pick a plan, then "Book this slot" → the create form with it preselected. */
export function PlacementBooking({ plans, placementKey, isAvailable }: { plans: AdPlan[]; placementKey: string; isAvailable: boolean }) {
  const { t } = useI18n();
  const [planId, setPlanId] = useState<string | null>(plans[0]?.id ?? null);
  if (plans.length === 0) return <p className="text-sm text-muted-foreground">{t.ads.landing.noPlans}</p>;
  return (
    <div className="space-y-5">
      <PlanOptions plans={plans} value={planId} onChange={setPlanId} name={`plan-${placementKey}`} />
      {isAvailable ? (
        <Button asChild variant="accent" size="lg">
          <Link href={planId ? `/advertise/new?plan=${planId}` : "/advertise/new"}>
            {t.ads.landing.bookSlot}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>
      ) : (
        <Button asChild variant="outline" size="lg">
          <Link href="/#contact">{t.ads.house.joinWaitlist}</Link>
        </Button>
      )}
    </div>
  );
}

/** Scrolls the `?placement=` section into view once on load. */
export function ScrollIntoViewOnMount({ targetId }: { targetId: string }) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    document.getElementById(targetId)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [targetId]);
  return null;
}
