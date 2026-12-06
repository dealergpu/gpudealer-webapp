import {
  AdBillingType,
  AdCampaignStatus,
  AdDeliveryState,
  AdPauseSource,
  AdSubscriptionStatus,
  type AdCampaign,
  type AdDurationUnit,
  type AdPlan,
  type AdStatsDailyRow,
  type ServedAd,
} from "@/lib/api";
import { localizePath, type Locale } from "@/i18n/config";

// Shared by Server and Client Components — keep it free of hooks and
// `'use client'`.

export const PLACEMENT_HOMEPAGE = "homepage_banner";
export const PLACEMENT_LISTING = "listing_detail_suggested";

/** Mirrors the API's validation (§5.2), for counters and early feedback only. */
export const AD_LIMITS = {
  headline: 80,
  title: 120,
  description: 300,
  ctaLabel: 30,
  destinationUrl: 2048,
  altText: 200,
  minPeriods: 1,
  maxPeriods: 90,
  maxStartDays: 180,
  maxStatsDays: 366,
} as const;

/** The fields every ad creative renders — a served ad, or a preview of a draft. */
export type AdCreativeContent = Pick<
  ServedAd,
  "headline" | "title" | "description" | "altText" | "ctaLabel" | "displayDomain"
> & { backgroundImageUrl: string | null };

// ---------------------------------------------------------------------------
// Money — amounts are decimal strings ("50", "150.5"). Arithmetic is done in
// integer cents; floats are only used to hand a value to Intl for display.
// ---------------------------------------------------------------------------

/** "150.5" → 15050. Returns null for anything that isn't a plain decimal. */
export function toCents(amount: string | null | undefined): number | null {
  if (amount == null) return null;
  const match = /^(\d+)(?:\.(\d{1,2})\d*)?$/.exec(amount.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

export function formatCents(cents: number, currency: string, intl: string): string {
  return new Intl.NumberFormat(intl, {
    style: "currency",
    currency: currency || "USD",
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

/** Formats a decimal-string amount, or "—" when it's missing. */
export function formatAmount(amount: string | null | undefined, currency: string, intl: string): string {
  const cents = toCents(amount);
  return cents == null ? "—" : formatCents(cents, currency, intl);
}

/** Whole-percent saving of `amount` vs `compareAt`, or null when there's none. */
export function discountPercent(amount: string, compareAt: string | null): number | null {
  const now = toCents(amount);
  const was = toCents(compareAt);
  if (now == null || was == null || was <= now) return null;
  return Math.round(((was - now) * 100) / was);
}

/** The cheapest plan by price (ties keep API order). */
export function cheapestPlan(plans: AdPlan[]): AdPlan | null {
  let best: AdPlan | null = null;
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

// ---------------------------------------------------------------------------
// Durations
// ---------------------------------------------------------------------------

type UnitMessages = Record<AdDurationUnit, { one: string; many: string; per: string }>;

/** "3 days", "2 weeks", "1 month". */
export function formatDuration(units: UnitMessages, unit: AdDurationUnit, count: number): string {
  const m = units[unit];
  return (count === 1 ? m.one : m.many).replace("{count}", String(count));
}

/** "day", "week" — or "3 days" for multi-unit plans — for "$50 / day". */
export function formatPer(units: UnitMessages, unit: AdDurationUnit, count: number): string {
  return count === 1 ? units[unit].per : formatDuration(units, unit, count);
}

/** Seconds → { days, hours, minutes }, for "Paused time credited: 2 days 4 h". */
export function splitSeconds(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  return { days: Math.floor(s / 86_400), hours: Math.floor((s % 86_400) / 3_600), minutes: Math.floor((s % 3_600) / 60) };
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

export function formatAdDate(iso: string | null | undefined, intl: string, withTime = false): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(intl, {
    year: "numeric",
    month: "short",
    day: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  });
}

/** `yyyy-mm-dd` (UTC) for a Date, as used by `<input type="date">` and stats ranges. */
export function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

/** Whole days between two `yyyy-mm-dd` strings (inclusive range length − 1). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** The API's `daily` rows skip days with no events; fill them with zeros. */
export function fillDailyGaps(rows: AdStatsDailyRow[], from: string, to: string): AdStatsDailyRow[] {
  const byDate = new Map(rows.map((row) => [row.date, row]));
  const days: AdStatsDailyRow[] = [];
  const end = Date.parse(`${to.slice(0, 10)}T00:00:00Z`);
  for (let day = Date.parse(`${from.slice(0, 10)}T00:00:00Z`); day <= end && days.length <= 400; day += 86_400_000) {
    const date = new Date(day).toISOString().slice(0, 10);
    days.push(byDate.get(date) ?? { date, impressions: 0, clicks: 0, ctr: 0 });
  }
  return days;
}

/** `ctr` is a fraction (0.0201 → "2.01%"). */
export function formatCtr(ctr: number | null | undefined, intl: string): string {
  if (ctr == null) return "—";
  return new Intl.NumberFormat(intl, { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(ctr);
}

// ---------------------------------------------------------------------------
// Links
// ---------------------------------------------------------------------------

const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, "");

export const AD_IMPRESSIONS_URL = `${API_BASE}/api/v1/ads/impressions`;

/**
 * The tracked click URL (absolute, on the API domain) with where it was
 * clicked. The API records the click and redirects to the advertiser.
 */
export function adClickHref(clickUrl: string, sourcePage: string, listingId?: string): string {
  const params = new URLSearchParams({ source: sourcePage });
  if (listingId) params.set("listing", listingId);
  return `${clickUrl}${clickUrl.includes("?") ? "&" : "?"}${params}`;
}

/** "https://www.example.com/x" → "example.com"; null if it isn't a URL. */
export function domainOf(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

/** Return URLs for Stripe Checkout / the billing portal, on this origin and locale. */
export function campaignReturnUrls(campaignId: string, locale: Locale) {
  const base = `${window.location.origin}${localizePath(`/advertise/campaigns/${campaignId}`, locale)}`;
  return {
    successUrl: `${base}?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancelUrl: `${base}?checkout=cancelled`,
    portalReturnUrl: base,
  };
}

export function stripeDashboardUrl(kind: "payments" | "invoices" | "subscriptions", id: string, livemode: boolean): string {
  return `https://dashboard.stripe.com/${livemode ? "" : "test/"}${kind}/${id}`;
}

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

export type StatusTone = "neutral" | "amber" | "blue" | "green" | "red";

export const CAMPAIGN_STATUS_TONE: Record<AdCampaignStatus, StatusTone> = {
  DRAFT: "neutral",
  PENDING_PAYMENT: "amber",
  PENDING_REVIEW: "blue",
  ACTIVE: "green",
  PAUSED: "amber",
  REJECTED: "red",
  CANCELLED: "neutral",
};

export const STATUS_TONE_CLASS: Record<StatusTone, string> = {
  neutral: "border-border bg-muted text-muted-foreground",
  amber: "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  blue: "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-400",
  green: "border-emerald-600/20 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400",
  red: "border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-400",
};

const UNPAID: AdCampaignStatus[] = [AdCampaignStatus.DRAFT, AdCampaignStatus.PENDING_PAYMENT];
const SENDS_BACK_TO_REVIEW: AdCampaignStatus[] = [AdCampaignStatus.ACTIVE, AdCampaignStatus.PAUSED, AdCampaignStatus.REJECTED];

export const isUnpaid = (status: AdCampaignStatus) => UNPAID.includes(status);

/** Editing the creative in these statuses sends the ad back to review. */
export const editSendsToReview = (status: AdCampaignStatus) => SENDS_BACK_TO_REVIEW.includes(status);

/**
 * Which advertiser actions to show (§4.2). Only hides buttons — the API
 * enforces every rule and answers 409 otherwise.
 */
export function campaignActions(campaign: AdCampaign) {
  const { status, deliveryState, pauseSource, subscription } = campaign;
  const subscriptionLive =
    subscription != null &&
    subscription.status !== AdSubscriptionStatus.CANCELED &&
    subscription.status !== AdSubscriptionStatus.INCOMPLETE_EXPIRED;
  return {
    edit: status !== AdCampaignStatus.CANCELLED,
    changePlan: isUnpaid(status),
    pay: isUnpaid(status),
    cancel: isUnpaid(status),
    pause: status === AdCampaignStatus.ACTIVE && deliveryState !== AdDeliveryState.ENDED,
    resume: status === AdCampaignStatus.PAUSED && pauseSource === AdPauseSource.ADVERTISER,
    pausedByAdmin: status === AdCampaignStatus.PAUSED && pauseSource === AdPauseSource.ADMIN,
    autoRenew:
      subscriptionLive &&
      campaign.billingType === AdBillingType.SUBSCRIPTION &&
      status !== AdCampaignStatus.REJECTED &&
      status !== AdCampaignStatus.CANCELLED &&
      !isUnpaid(status),
  };
}

/** Stats are worth showing once the campaign has ever been scheduled. */
export const hasStats = (campaign: Pick<AdCampaign, "status" | "startsAt">) =>
  campaign.startsAt != null || campaign.status === AdCampaignStatus.ACTIVE || campaign.status === AdCampaignStatus.PAUSED;

/** Fraction of the paid period that has elapsed (0–1), or null when unscheduled. */
export function elapsedFraction(startsAt: string | null, endsAt: string | null, now = Date.now()): number | null {
  if (!startsAt || !endsAt) return null;
  const start = Date.parse(startsAt);
  const end = Date.parse(endsAt);
  if (!(end > start)) return null;
  return Math.min(1, Math.max(0, (now - start) / (end - start)));
}

/** A served-ads placement key is safe to put in a URL/id. */
export const isPlacementKey = (value: unknown): value is string => typeof value === "string" && /^[a-z0-9_]{1,64}$/.test(value);
