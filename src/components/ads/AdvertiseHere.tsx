'use client';

import type { CSSProperties } from "react";
import { ArrowRight, Megaphone } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { formatAmount, formatPer } from "@/lib/ads";
import type { AdPlan } from "@/lib/api";
import { cn } from "@/lib/utils";

export type HouseAdInfo = {
  placementKey: string;
  /** Cheapest active plan, when the placements request succeeded. */
  cheapest: AdPlan | null;
  /** False when every slot is booked; unknown (true) when the ad request failed. */
  isAvailable: boolean;
  ratio?: { width: number | null; height: number | null } | null;
};

function usePriceLine({ cheapest, isAvailable }: HouseAdInfo) {
  const { t, intl } = useI18n();
  if (!isAvailable) return t.ads.house.fullyBooked;
  if (!cheapest) return null;
  return fmt(t.ads.house.fromPrice, {
    price: formatAmount(cheapest.amount, cheapest.currency, intl),
    per: formatPer(t.ads.units, cheapest.durationUnit, cheapest.durationCount),
  });
}

/** Fully booked → the contact form (waitlist); otherwise the slot on /advertise. */
const houseHref = ({ placementKey, isAvailable }: HouseAdInfo) =>
  isAvailable ? `/advertise?placement=${placementKey}` : "/#contact";

/**
 * GPUDealer's own "Advertise here" banner for an empty homepage slot. An
 * internal link — not an ad, never tracked as a click or impression.
 */
export function AdvertiseHereBanner(info: HouseAdInfo) {
  const { t } = useI18n();
  const priceLine = usePriceLine(info);
  const style = {
    "--ad-ratio": info.ratio?.width && info.ratio.height ? `${info.ratio.width} / ${info.ratio.height}` : "4 / 1",
  } as CSSProperties;

  return (
    <Link
      href={houseHref(info)}
      style={style}
      data-nav="dark"
      className="dark group relative block aspect-[2/1] overflow-hidden rounded-3xl border border-white/10 bg-background text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:aspect-[3/1] lg:aspect-(--ad-ratio)"
    >
      <div className="absolute inset-0 bg-grid [mask-image:radial-gradient(ellipse_60%_100%_at_20%_0%,black,transparent)]" />
      <div className="pointer-events-none absolute -right-[10%] -top-1/2 h-[200%] w-[60%] rounded-full bg-[radial-gradient(closest-side,hsl(357_90%_50%/0.28),hsl(25_95%_55%/0.08)_60%,transparent)] blur-2xl" />
      <div className="relative flex h-full flex-col justify-end gap-3 p-5 md:flex-row md:items-end md:justify-between md:gap-8 md:p-8">
        <div>
          <p className="mb-2 font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">{t.ads.house.eyebrow}</p>
          <p className="font-display text-2xl leading-[1.02] tracking-[-0.01em] md:text-4xl lg:text-5xl">{t.ads.house.headline}</p>
          {priceLine && <p className="mt-2 text-sm text-muted-foreground">{priceLine}</p>}
        </div>
        <span className="inline-flex w-fit shrink-0 items-center gap-2 rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition-transform group-hover:translate-x-0.5">
          {info.isAvailable ? t.ads.house.cta : t.ads.house.joinWaitlist}
          <ArrowRight className="h-4 w-4" />
        </span>
      </div>
    </Link>
  );
}

/** Compact "Advertise here" card for the listing page's sponsored position. */
export function AdvertiseHereCard(info: HouseAdInfo) {
  const { t } = useI18n();
  const priceLine = usePriceLine(info);
  return (
    <Link
      href={houseHref(info)}
      className={cn(
        "group flex h-full min-h-[360px] flex-col rounded-2xl border border-dashed border-foreground/20 bg-secondary/40 p-5 transition-colors hover:border-foreground/40 hover:bg-secondary/70",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
      )}
    >
      <Megaphone className="h-5 w-5 text-accent" strokeWidth={1.5} />
      <div className="mt-auto">
        <p className="font-display text-3xl leading-[1.05]">{t.ads.house.cardTitle}</p>
        <p className="mt-2 text-sm text-muted-foreground">{t.ads.house.cardBody}</p>
        {priceLine && <p className="mt-3 font-mono text-xs text-foreground/80">{priceLine}</p>}
        <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium">
          {info.isAvailable ? t.ads.house.cta : t.ads.house.joinWaitlist}
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  );
}
