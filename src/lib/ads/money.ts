import { formatListingPrice } from "@/lib/listing-price";

// The API sends money as decimal strings ("50", "150.5", "700.00"). Anything
// we compute (a live total, a discount) is done in integer cents, never on
// floats; every stored total comes from the API.

/** "150.5" → 15050. Returns null for anything that isn't a plain decimal. */
export function toCents(amount: string | null | undefined): number | null {
  if (amount == null) return null;
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(amount.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

/** 15050 → "150.50". */
export function centsToDecimal(cents: number): string {
  const whole = Math.trunc(cents / 100);
  const rest = Math.abs(cents % 100);
  return `${whole}.${String(rest).padStart(2, "0")}`;
}

/**
 * Formats an amount in its own currency with the site's price formatter:
 * whole amounts without decimals ("$50"), others with two ("$150.50").
 */
export function formatMoney(amount: string | null | undefined, currency: string | null | undefined): string {
  const cents = toCents(amount ?? null);
  if (cents == null) return amount ?? "";
  return formatListingPrice(
    { price: centsToDecimal(cents), currency: currency || "USD" },
    cents % 100 === 0 ? 0 : 2,
  );
}

export function formatCents(cents: number, currency: string | null | undefined): string {
  return formatMoney(centsToDecimal(cents), currency);
}

/** Unit price × periods, in cents. */
export function multiplyAmount(unitAmount: string, periods: number): number | null {
  const cents = toCents(unitAmount);
  return cents == null ? null : cents * periods;
}

/** Whole-percent discount of `amount` against `compareAt` ("40" vs "50" → 20), or null. */
export function discountPercent(amount: string, compareAt: string | null | undefined): number | null {
  const now = toCents(amount);
  const was = toCents(compareAt ?? null);
  if (now == null || was == null || was <= now) return null;
  return Math.round(((was - now) * 100) / was);
}
