'use client';

import type { CSSProperties, ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { PLACEMENT_HOMEPAGE, type AdCreativeContent } from "@/lib/ads";
import { cn } from "@/lib/utils";

/** `responsive` follows the viewport; the others force one layout (form preview). */
export type AdLayout = "responsive" | "desktop" | "mobile";

type CreativeProps = {
  ad: AdCreativeContent;
  /** Tracked click URL. Omitted for previews, which render without a link. */
  href?: string;
  layout?: AdLayout;
  className?: string;
};

/** Background image (or a neutral gradient while a draft has none) + legibility overlay. */
function Backdrop({ ad }: { ad: AdCreativeContent }) {
  return (
    <>
      {ad.backgroundImageUrl ? (
        <img
          src={ad.backgroundImageUrl}
          alt={ad.altText || ad.headline}
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-[1.2s] ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.03]"
        />
      ) : (
        <div className="absolute inset-0 bg-linear-to-br from-zinc-700 via-zinc-800 to-zinc-950" />
      )}
      <div className="absolute inset-0 bg-linear-to-t from-black/85 via-black/45 to-black/10" />
    </>
  );
}

/** "SPONSORED · example.com" — required on every ad, always real text. */
function SponsoredLabel({ domain }: { domain: string }) {
  const { t } = useI18n();
  return (
    <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/80">
      {t.ads.sponsored}
      {domain && <span className="normal-case tracking-normal"> · {domain}</span>}
    </p>
  );
}

function Shell({
  href,
  className,
  style,
  children,
}: {
  href?: string;
  className: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const classes = cn(
    "group relative block overflow-hidden text-white",
    href && "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
    className,
  );
  return href ? (
    <a href={href} target="_blank" rel="sponsored noopener" className={classes} style={style}>
      {children}
    </a>
  ) : (
    <div className={classes} style={style}>
      {children}
    </div>
  );
}

const BANNER_RATIO: Record<AdLayout, string> = {
  // A taller crop on small screens keeps the text overlay readable.
  responsive: "aspect-[2/1] md:aspect-[3/1] lg:aspect-(--ad-ratio)",
  mobile: "aspect-[2/1]",
  desktop: "aspect-(--ad-ratio)",
};

/** Full-width homepage banner. */
export function HomepageBanner({
  ad,
  href,
  layout = "responsive",
  ratio,
  className,
}: CreativeProps & { ratio?: { width: number | null; height: number | null } | null }) {
  const { t } = useI18n();
  const desktop = layout === "desktop";
  const mobile = layout === "mobile";
  const style = { "--ad-ratio": ratio?.width && ratio.height ? `${ratio.width} / ${ratio.height}` : "4 / 1" } as CSSProperties;

  return (
    <Shell href={href} style={style} className={cn("w-full rounded-3xl bg-zinc-900", BANNER_RATIO[layout], className)}>
      <Backdrop ad={ad} />
      <div className={cn("relative flex h-full flex-col justify-end gap-1 p-5", desktop ? "p-8" : !mobile && "md:p-8")}>
        <SponsoredLabel domain={ad.displayDomain} />
        <div className={cn("flex flex-col gap-3", desktop ? "flex-row items-end justify-between gap-8" : !mobile && "md:flex-row md:items-end md:justify-between md:gap-8")}>
          <div className="min-w-0">
            <p className={cn("font-display text-2xl leading-[1.05] tracking-[-0.01em] line-clamp-2", desktop ? "text-5xl" : !mobile && "md:text-4xl lg:text-5xl")}>
              {ad.headline}
            </p>
            <p className="mt-1 truncate text-sm font-medium text-white/90 md:text-base">{ad.title}</p>
            {ad.description && (
              <p className={cn("mt-1 line-clamp-2 max-w-2xl text-xs text-white/70", mobile ? "hidden" : desktop ? "text-sm" : "hidden sm:block md:text-sm")}>
                {ad.description}
              </p>
            )}
          </div>
          <span className="inline-flex w-fit shrink-0 items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-medium text-zinc-950 transition-transform group-hover:translate-x-0.5">
            {ad.ctaLabel || t.ads.learnMore}
            <ArrowRight className="h-4 w-4" />
          </span>
        </div>
      </div>
    </Shell>
  );
}

/** Sponsored card among the listing page's "Suggested GPUs" — same outer size as a ListingCard. */
export function AdCard({ ad, href, className }: CreativeProps) {
  const { t } = useI18n();
  return (
    <Shell href={href} className={cn("h-full min-h-[360px] rounded-2xl border border-border bg-zinc-900", className)}>
      <Backdrop ad={ad} />
      <div className="relative flex h-full min-h-[360px] flex-col p-5">
        <SponsoredLabel domain={ad.displayDomain} />
        <div className="mt-auto">
          <p className="font-display text-3xl leading-[1.05] line-clamp-3">{ad.headline}</p>
          <p className="mt-2 truncate text-sm font-medium text-white/90">{ad.title}</p>
          {ad.description && <p className="mt-1 line-clamp-2 text-xs text-white/70">{ad.description}</p>}
          <span className="mt-4 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-medium text-zinc-950 transition-transform group-hover:translate-x-0.5">
            {ad.ctaLabel || t.ads.learnMore}
            <ArrowRight className="h-4 w-4" />
          </span>
        </div>
      </div>
    </Shell>
  );
}

/** The right creative for a placement key. */
export function AdCreative({
  placementKey,
  ...props
}: CreativeProps & { placementKey: string; ratio?: { width: number | null; height: number | null } | null }) {
  return placementKey === PLACEMENT_HOMEPAGE ? <HomepageBanner {...props} /> : <AdCard {...props} />;
}
