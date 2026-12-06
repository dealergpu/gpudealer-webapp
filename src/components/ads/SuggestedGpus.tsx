import { getI18n } from "@/i18n/server";
import { getListings, ListingSortBy, type GetListingsParams, type Listing } from "@/lib/api";
import { PLACEMENT_LISTING } from "@/lib/ads";
import { ListingCard, ListingCardSkeleton } from "@/components/ListingCard";
import { loadSlot } from "@/components/ads/load-ads";
import { ViewableAd } from "@/components/ads/ViewableAd";
import { AdvertiseHereCard } from "@/components/ads/AdvertiseHere";

// Four cards in one row: three similar listings with the sponsored
// position (a live ad, or "Advertise here") as the second card.
const LISTING_SLOTS = 3;
const FETCH_LIMIT = 8;
const GRID = "grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4";

async function fetchSimilar(params: GetListingsParams): Promise<Listing[] | null> {
  try {
    const response = await getListings({ ...params, hasImages: true, limit: FETCH_LIMIT, sortBy: ListingSortBy.newest });
    return response.data;
  } catch {
    return null;
  }
}

/** Same GPU model when known, topped up from the same category. */
async function loadSuggestions(listing: Listing): Promise<Listing[]> {
  const seen = new Set([listing.id]);
  const picked: Listing[] = [];
  const take = (results: Listing[] | null) => {
    for (const item of results ?? []) {
      if (picked.length >= LISTING_SLOTS) return;
      if (!seen.has(item.id)) {
        seen.add(item.id);
        picked.push(item);
      }
    }
  };

  take(await fetchSimilar(listing.gpuModel ? { gpuModel: listing.gpuModel } : { category: listing.category }));
  if (picked.length < LISTING_SLOTS && listing.gpuModel) {
    take(await fetchSimilar({ category: listing.category }));
  }
  return picked;
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby="suggested-heading" className="border-t border-border pt-12">
      <h2 id="suggested-heading" className="mb-6 font-display text-3xl sm:text-4xl">{title}</h2>
      {children}
    </section>
  );
}

/**
 * Similar listings with one sponsored card. Hidden entirely when there are
 * no suggestions; a failed ad request just falls back to "Advertise here".
 */
export async function SuggestedGpus({ listing }: { listing: Listing }) {
  const [{ t }, listings, slot] = await Promise.all([getI18n(), loadSuggestions(listing), loadSlot(PLACEMENT_LISTING)]);
  if (listings.length === 0) return null;

  const sponsored = slot.ad ? (
    <ViewableAd
      key="sponsored"
      ad={slot.ad}
      placementKey={PLACEMENT_LISTING}
      sourcePage="listing"
      listingId={listing.id}
      className="h-full"
    />
  ) : (
    <AdvertiseHereCard key="sponsored" {...slot.house} />
  );
  const cards = listings.map((item) => <ListingCard key={item.id} listing={item} />);
  cards.splice(1, 0, sponsored);

  return (
    <Shell title={t.ads.suggested.title}>
      <div className={GRID}>{cards}</div>
    </Shell>
  );
}

export async function SuggestedGpusSkeleton() {
  const { t } = await getI18n();
  return (
    <Shell title={t.ads.suggested.title}>
      <div className={GRID}>
        {Array.from({ length: LISTING_SLOTS + 1 }, (_, i) => <ListingCardSkeleton key={i} />)}
      </div>
    </Shell>
  );
}
