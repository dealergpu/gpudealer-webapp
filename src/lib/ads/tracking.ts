'use client';

import { useEffect, useRef, type RefObject } from "react";

// Where an ad is shown, for the API's analytics: ^[a-z0-9/_-]{1,200}$.
export type AdSourcePage = "home" | "listing";

export const AD_PLACEMENTS = {
  homepage: "homepage_banner",
  listing: "listing_detail_suggested",
} as const;

/**
 * The click link for an ad: the API's own `clickUrl` (it records the click
 * and 302s to the advertiser, adding UTM tags), plus where it was clicked.
 * Never link to the destination directly — the API doesn't return it.
 */
export function adClickHref(clickUrl: string, sourcePage: AdSourcePage, listingId?: string): string {
  try {
    const url = new URL(clickUrl);
    url.searchParams.set("source", sourcePage);
    if (listingId) url.searchParams.set("listing", listingId);
    return url.toString();
  } catch {
    return clickUrl;
  }
}

function sendImpression(body: { placement: string; campaignIds: string[]; sourcePage: string; listingId?: string }) {
  const base = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, "");
  const url = `${base}/api/v1/ads/impressions`;
  const json = JSON.stringify(body);
  // text/plain keeps this a "simple" request: sendBeacon can't do a CORS
  // preflight, which a JSON content type would trigger.
  const ok = navigator.sendBeacon?.(url, new Blob([json], { type: "text/plain" }));
  if (!ok) {
    fetch(url, { method: "POST", body: json, keepalive: true, headers: { "Content-Type": "text/plain" } }).catch(() => {});
  }
}

const VISIBLE_RATIO = 0.5;
const VISIBLE_MS = 1000;

/**
 * Reports one impression per ad per page view, only once the ad has been
 * ≥ 50% visible for 1 continuous second (IAB/MRC display viewability).
 */
export function useViewableImpression(
  ref: RefObject<HTMLElement | null>,
  options: { adId: string | null; placement: string; sourcePage: AdSourcePage; listingId?: string },
) {
  const { adId, placement, sourcePage, listingId } = options;
  const sent = useRef(new Set<string>());

  useEffect(() => {
    const el = ref.current;
    if (!el || !adId || sent.current.has(adId) || typeof IntersectionObserver === "undefined") return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    let visible = false;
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
        visible = entry.isIntersecting && entry.intersectionRatio >= VISIBLE_RATIO;
        if (visible) start();
        else stop();
      },
      { threshold: [0, VISIBLE_RATIO] },
    );
    observer.observe(el);

    // A hidden tab isn't "seen": pause the timer and restart it on return.
    const onVisibility = () => {
      if (document.visibilityState !== "visible") stop();
      else if (visible) start();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      stop();
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [ref, adId, placement, sourcePage, listingId]);
}
