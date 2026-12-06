import type { Metadata } from "next";
import { ArrowRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { alternatesFor, getI18n, openGraphLocale } from "@/i18n/server";
import { fmt } from "@/i18n/format";
import { getAdPlacements, type AdPlacement } from "@/lib/api";
import { PLACEMENT_HOMEPAGE, isPlacementKey, type AdCreativeContent } from "@/lib/ads";
import { PageHeader } from "@/components/layout/PageHeader";
import { Reveal } from "@/components/motion/Reveal";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { AdCreative } from "@/components/ads/AdCreative";
import { PlacementBooking, ScrollIntoViewOnMount } from "@/components/ads/PlanPicker";
import { cn } from "@/lib/utils";

// Prices and availability change with bookings — render per request.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  const l = t.ads.landing;
  return {
    title: l.metaTitle,
    description: l.metaDescription,
    alternates: await alternatesFor("/advertise"),
    openGraph: { ...(await openGraphLocale()), title: l.metaTitle, description: l.metaDescription },
  };
}

async function loadPlacements(): Promise<AdPlacement[] | null> {
  try {
    return (await getAdPlacements({ cache: "no-store" })).data;
  } catch {
    return null;
  }
}

function SectionEyebrow({ children }: { children: React.ReactNode }) {
  return <p className="mb-4 font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">{children}</p>;
}

export default async function AdvertisePage({ searchParams }: { searchParams: Promise<{ placement?: string | string[] }> }) {
  const [{ t }, placements, query] = await Promise.all([getI18n(), loadPlacements(), searchParams]);
  const l = t.ads.landing;
  const highlight = isPlacementKey(query.placement) ? query.placement : null;
  const sample: AdCreativeContent = {
    headline: l.sampleHeadline,
    title: l.sampleTitle,
    description: l.sampleDescription,
    ctaLabel: l.sampleCta,
    altText: null,
    displayDomain: "your-company.com",
    backgroundImageUrl: null,
  };

  return (
    <>
      <PageHeader eyebrow={l.eyebrow} title={l.title} description={l.intro}>
        <Button asChild variant="accent" size="lg">
          <Link href="/advertise/new">
            {l.createCta}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>
      </PageHeader>

      <div className="container mx-auto space-y-8 px-4 py-16 sm:px-6 lg:px-8">
        {placements == null ? (
          <div className="rounded-3xl border border-border bg-card px-6 py-16 text-center">
            <p className="font-display text-3xl">{l.loadFailed}</p>
            <p className="mt-2 text-muted-foreground">{t.common.genericError}</p>
          </div>
        ) : placements.length === 0 ? (
          <div className="rounded-3xl border border-border bg-card px-6 py-16 text-center">
            <p className="font-display text-3xl">{l.noPlacements}</p>
          </div>
        ) : (
          placements.map((placement) => {
            const isBanner = placement.key === PLACEMENT_HOMEPAGE;
            const highlighted = placement.key === highlight;
            const sectionId = `placement-${placement.key}`;
            return (
              <section
                key={placement.id}
                id={sectionId}
                aria-labelledby={`${sectionId}-title`}
                className={cn(
                  "scroll-mt-28 rounded-3xl border bg-card p-6 md:p-8",
                  highlighted ? "border-accent ring-2 ring-accent/30" : "border-border",
                )}
              >
                {highlighted && <ScrollIntoViewOnMount targetId={sectionId} />}
                <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
                  <div className="max-w-2xl">
                    <h2 id={`${sectionId}-title`} className="font-display text-4xl leading-none">{placement.name}</h2>
                    {placement.description && <p className="mt-3 text-muted-foreground">{placement.description}</p>}
                    {placement.recommendedWidth && placement.recommendedHeight && (
                      <p className="mt-2 font-mono text-xs text-muted-foreground">
                        {fmt(l.recommendedSize, { width: placement.recommendedWidth, height: placement.recommendedHeight })}
                      </p>
                    )}
                  </div>
                  {placement.maxActiveAds != null && (
                    <span
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs font-medium",
                        placement.isAvailable
                          ? "border-emerald-600/20 bg-emerald-600/10 text-emerald-700"
                          : "border-amber-500/25 bg-amber-500/10 text-amber-700",
                      )}
                    >
                      {placement.isAvailable
                        ? fmt(placement.availableSlots === 1 ? l.slotLeft : l.slotsLeft, { count: placement.availableSlots ?? 0 })
                        : l.fullyBooked}
                    </span>
                  )}
                </div>

                <div className={cn("grid gap-8", isBanner ? "grid-cols-1" : "lg:grid-cols-[minmax(0,300px)_1fr]")}>
                  <div>
                    <p className="mb-2 font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">{l.preview}</p>
                    <AdCreative
                      placementKey={placement.key}
                      ad={sample}
                      ratio={{ width: placement.recommendedWidth, height: placement.recommendedHeight }}
                    />
                  </div>
                  <PlacementBooking plans={placement.plans} placementKey={placement.key} isAvailable={placement.isAvailable} />
                </div>
              </section>
            );
          })
        )}

        <section aria-labelledby="advertise-faq" className="grid gap-10 pt-12 lg:grid-cols-12">
          <Reveal className="lg:col-span-4">
            <SectionEyebrow>{l.faqEyebrow}</SectionEyebrow>
            <h2 id="advertise-faq" className="font-display text-5xl leading-[0.95]">{l.faqTitle}</h2>
          </Reveal>
          <Accordion type="single" collapsible className="lg:col-span-8">
            {l.faq.map((item) => (
              <AccordionItem key={item.q} value={item.q}>
                <AccordionTrigger className="text-left">{item.q}</AccordionTrigger>
                <AccordionContent className="text-muted-foreground">{item.a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>
      </div>
    </>
  );
}
