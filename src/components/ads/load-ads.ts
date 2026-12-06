import { getAdPlacements, getAds, type AdPlacement, type ServedAds } from "@/lib/api";
import { cheapestPlan } from "@/lib/ads";
import type { HouseAdInfo } from "@/components/ads/AdvertiseHere";

// Server-only helpers for the ad slots. Neither ever throws: an ad problem
// must never break the page that hosts the slot.

const AD_TIMEOUT_MS = 2000;

let warned = false;
function warnOnce(error: unknown) {
  if (warned) return;
  warned = true;
  console.warn("Ad slot fell back to the house banner:", error instanceof Error ? error.message : error);
}

/** The ad to show in a slot right now (random rotation, never cached), or null on failure. */
export async function loadServedAds(placement: string): Promise<ServedAds | null> {
  try {
    const response = await getAds(
      { placement, limit: 1 },
      { cache: "no-store", signal: AbortSignal.timeout(AD_TIMEOUT_MS) },
    );
    return response.data;
  } catch (error) {
    warnOnce(error);
    return null;
  }
}

/** One placement with its plans and availability, or null on failure/unknown key. */
async function loadPlacement(key: string): Promise<AdPlacement | null> {
  try {
    const response = await getAdPlacements({ cache: "no-store", signal: AbortSignal.timeout(AD_TIMEOUT_MS) });
    return response.data.find((placement) => placement.key === key) ?? null;
  } catch (error) {
    warnOnce(error);
    return null;
  }
}

/**
 * Everything a slot needs: the ad if there is one, else what the
 * "Advertise here" house ad shows (lowest price, availability). Both
 * requests run in parallel so an empty slot doesn't wait twice.
 */
export async function loadSlot(placementKey: string) {
  const [served, placement] = await Promise.all([loadServedAds(placementKey), loadPlacement(placementKey)]);
  const ad = served?.ads[0] ?? null;
  const ratio = served?.placement ?? placement ?? null;
  const house: HouseAdInfo = {
    placementKey,
    cheapest: placement ? cheapestPlan(placement.plans) : null,
    isAvailable: served?.placement?.isAvailable ?? placement?.isAvailable ?? true,
    ratio: ratio ? { width: ratio.recommendedWidth, height: ratio.recommendedHeight } : null,
  };
  return { ad, house };
}
