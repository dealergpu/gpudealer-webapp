import type { Messages } from "@/i18n/messages";
import { fmt } from "@/i18n/format";
import { AdBillingType, AdDurationUnit, type AdPlan } from "@/lib/api";
import { toCents } from "@/lib/ads/money";

type AdsMessages = Messages["ads"];

export const formatAdDate = (iso: string | null | undefined, intl: string) =>
  iso
    ? new Date(iso).toLocaleDateString(intl, { year: "numeric", month: "short", day: "numeric" })
    : null;

export const formatAdDateTime = (iso: string | null | undefined, intl: string) =>
  iso
    ? new Date(iso).toLocaleString(intl, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
    : null;

/** "3 days", "1 week", "2 months". */
export function durationLabel(unit: AdDurationUnit, count: number, m: AdsMessages): string {
  const u = m.units;
  const one = count === 1;
  switch (unit) {
    case AdDurationUnit.DAY:
      return fmt(one ? u.day : u.days, { count });
    case AdDurationUnit.WEEK:
      return fmt(one ? u.week : u.weeks, { count });
    case AdDurationUnit.MONTH:
      return fmt(one ? u.month : u.months, { count });
  }
}

/** The per-period unit for "$350 / week": "week", or "3 days" when a plan covers several. */
export function periodUnitLabel(unit: AdDurationUnit, count: number, m: AdsMessages): string {
  if (count !== 1) return durationLabel(unit, count, m);
  return unit === AdDurationUnit.DAY ? m.units.perDay : unit === AdDurationUnit.WEEK ? m.units.perWeek : m.units.perMonth;
}

/** "One-time × 2", "Weekly", "Monthly". */
export function billingLabel(
  campaign: { billingType: AdBillingType; durationUnit: AdDurationUnit; durationCount: number; periods: number },
  m: AdsMessages,
): string {
  if (campaign.billingType === AdBillingType.ONE_TIME) return fmt(m.billing.oneTimeTimes, { count: campaign.periods });
  if (campaign.durationCount === 1) {
    if (campaign.durationUnit === AdDurationUnit.WEEK) return m.billing.weekly;
    if (campaign.durationUnit === AdDurationUnit.MONTH) return m.billing.monthly;
    return m.billing.daily;
  }
  return fmt(m.billing.every, { unit: durationLabel(campaign.durationUnit, campaign.durationCount, m) });
}

/** "2 d 4 h" from seconds. */
export function formatSeconds(seconds: number, d: AdsMessages["detail"]): string {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  const parts = [];
  if (days) parts.push(fmt(d.durationDays, { count: days }));
  if (hours) parts.push(fmt(d.durationHours, { count: hours }));
  if (!days && !hours) parts.push(fmt(d.durationMinutes, { count: Math.max(minutes, 1) }));
  return parts.join(" ");
}

/** The cheapest plan by price, for "From $50/day". */
export function cheapestPlan<T extends Pick<AdPlan, "amount">>(plans: T[]): T | null {
  let best: T | null = null;
  let bestCents = Infinity;
  for (const plan of plans) {
    const cents = toCents(plan.amount);
    if (cents != null && cents < bestCents) {
      best = plan;
      bestCents = cents;
    }
  }
  return best;
}

/** CTR fraction → "2.01%". */
export function formatCtr(ctr: number, intl: string): string {
  return new Intl.NumberFormat(intl, { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(ctr);
}

export function formatCount(n: number, intl: string): string {
  return new Intl.NumberFormat(intl).format(n);
}
