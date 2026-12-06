'use client';

import { useEffect, useRef } from "react";
import { AD_IMPRESSIONS_URL, adClickHref, type AdCreativeContent } from "@/lib/ads";
import type { ServedAd } from "@/lib/api";
import { AdCreative } from "@/components/ads/AdCreative";

// IAB/MRC display viewability: ≥ 50% of the ad in view for ≥ 1 continuous second.
const VISIBLE_RATIO = 0.5;
const VISIBLE_MS = 1000;

/**
 * Fire-and-forget. `text/plain` keeps it a CORS "simple request" — a JSON
 * content type would need a preflight, which sendBeacon can't do. No auth;
 * the response (always 202) is ignored.
 */
function sendImpression(payload: { placement: string; campaignIds: string[]; sourcePage: string; listingId?: string }) {
  const body = JSON.stringify(payload);
  try {
    const sent = navigator.sendBeacon?.(AD_IMPRESSIONS_URL, new Blob([body], { type: "text/plain" }));
    if (!sent) {
      fetch(AD_IMPRESSIONS_URL, { method: "POST", body, keepalive: true, headers: { "Content-Type": "text/plain" } }).catch(() => {});
    }
  } catch {
    // Never let tracking surface to the visitor.
  }
}

/** Reports one impression per ad per page view, once it has actually been seen. */
function useViewableImpression(
  ref: React.RefObject<HTMLElement | null>,
  { adId, placement, sourcePage, listingId }: { adId: string; placement: string; sourcePage: string; listingId?: string },
) {
  const sent = useRef(new Set<string>());

  useEffect(() => {
    const el = ref.current;
    if (!el || sent.current.has(adId) || typeof IntersectionObserver === "undefined") return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    let inView = false;
    const stop = () => {
      if (timer) clearTimeout(timer);
      timer = null;
    };
    const start = () => {
      if (timer || sent.current.has(adId) || document.visibilityState !== "visible") return;
      timer = setTimeout(() => {
        timer = null;
        if (sent.current.has(adId)) return;
        sent.current.add(adId);
        sendImpression({ placement, campaignIds: [adId], sourcePage, ...(listingId ? { listingId } : {}) });
        observer.disconnect();
      }, VISIBLE_MS);
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        inView = entry.isIntersecting && entry.intersectionRatio >= VISIBLE_RATIO;
        if (inView) start();
        else stop();
      },
      { threshold: VISIBLE_RATIO },
    );
    // A background tab isn't "seen": pause the clock while hidden.
    const onVisibility = () => (document.visibilityState === "visible" && inView ? start() : stop());

    observer.observe(el);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [ref, adId, placement, sourcePage, listingId]);
}

/** A live ad: the creative, linked through the tracked click URL, with impression tracking. */
export function ViewableAd({
  ad,
  placementKey,
  sourcePage,
  listingId,
  ratio,
  className,
}: {
  ad: ServedAd;
  placementKey: string;
  sourcePage: string;
  listingId?: string;
  ratio?: { width: number | null; height: number | null } | null;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useViewableImpression(ref, { adId: ad.id, placement: placementKey, sourcePage, listingId });
  const content: AdCreativeContent = ad;

  return (
    <div ref={ref} className={className}>
      <AdCreative
        placementKey={placementKey}
        ad={content}
        ratio={ratio}
        href={adClickHref(ad.clickUrl, sourcePage, listingId)}
        className="h-full"
      />
    </div>
  );
}

