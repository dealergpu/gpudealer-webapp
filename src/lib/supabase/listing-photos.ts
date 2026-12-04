import type { SupabaseClient } from "@supabase/supabase-js";

// Listing photos are uploaded through the API (see src/lib/listing-photos.ts),
// which stores them in this bucket. The browser only deletes files here:
// replaced listing photos and profile pictures, and only inside the user's
// own `<supabase user id>/` folder.
export const LISTING_PHOTOS_BUCKET = "gpu-pics";

/** The storage path of a public gpu-pics URL, or null for any other URL. */
export function photoPathFromUrl(url: string): string | null {
  const marker = `/object/public/${LISTING_PHOTOS_BUCKET}/`;
  const index = url.indexOf(marker);
  return index === -1 ? null : decodeURIComponent(url.slice(index + marker.length));
}

/** Best-effort delete — a failed cleanup must never block the user. */
export async function removeListingPhotos(supabase: SupabaseClient, paths: string[]) {
  if (paths.length === 0) return;
  try {
    await supabase.storage.from(LISTING_PHOTOS_BUCKET).remove(paths);
  } catch (error) {
    console.error("Failed to clean up listing photos", error);
  }
}
