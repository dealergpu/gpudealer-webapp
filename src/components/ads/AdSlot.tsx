import { PLACEMENT_HOMEPAGE } from "@/lib/ads";
import { loadSlot } from "@/components/ads/load-ads";
import { ViewableAd } from "@/components/ads/ViewableAd";
import { AdvertiseHereBanner, AdvertiseHereCard } from "@/components/ads/AdvertiseHere";
import { cn } from "@/lib/utils";

/**
 * Server-rendered ad slot: a live ad (with viewability tracking) or the
 * "Advertise here" house ad when the slot is empty or the API is down.
 */
export async function AdSlot({
  placement,
  sourcePage,
  listingId,
  className,
}: {
  placement: string;
  sourcePage: string;
  listingId?: string;
  className?: string;
}) {
  const { ad, house } = await loadSlot(placement);
  const isBanner = placement === PLACEMENT_HOMEPAGE;

  if (ad) {
    return (
      <ViewableAd
        ad={ad}
        placementKey={placement}
        sourcePage={sourcePage}
        listingId={listingId}
        ratio={house.ratio}
        className={cn("h-full", className)}
      />
    );
  }
  return <div className={cn("h-full", className)}>{isBanner ? <AdvertiseHereBanner {...house} /> : <AdvertiseHereCard {...house} />}</div>;
}

export function AdSlotSkeleton({ placement, className }: { placement: string; className?: string }) {
  return placement === PLACEMENT_HOMEPAGE ? (
    <div className={cn("aspect-[2/1] w-full animate-pulse rounded-3xl bg-muted md:aspect-[3/1] lg:aspect-[4/1]", className)} />
  ) : (
    <div className={cn("h-full min-h-[360px] animate-pulse rounded-2xl bg-muted", className)} />
  );
}
