import type { SupabaseClient } from "@supabase/supabase-js";
import { LISTING_PHOTOS_BUCKET } from "@/lib/supabase/listing-photos";

// Ad background images live in the same bucket as listing photos, in an
// `ads/` folder inside the user's own `<supabase user id>/` folder — the
// bucket policies and the API's URL check only accept files under that
// user folder.
export const MAX_AD_PHOTO_BYTES = 2 * 1024 * 1024;

const EXTENSION_BY_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export const ACCEPTED_AD_PHOTO_TYPES = Object.keys(EXTENSION_BY_TYPE).join(",");

/** Returns a user-facing error message, or null if the file is acceptable. */
export function validateAdPhoto(file: File, messages: { typeNotAllowed: string; tooLarge: string }): string | null {
  if (!EXTENSION_BY_TYPE[file.type]) return messages.typeNotAllowed;
  if (file.size > MAX_AD_PHOTO_BYTES) return messages.tooLarge;
  return null;
}

export async function uploadAdPhoto(
  supabase: SupabaseClient,
  supabaseUserId: string,
  file: File,
): Promise<{ path: string; url: string }> {
  // A fresh name per upload, so browsers and CDNs never serve a stale image.
  const path = `${supabaseUserId}/ads/${crypto.randomUUID()}.${EXTENSION_BY_TYPE[file.type]}`;
  const { error } = await supabase.storage
    .from(LISTING_PHOTOS_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;

  const { data } = supabase.storage.from(LISTING_PHOTOS_BUCKET).getPublicUrl(path);
  return { path, url: data.publicUrl };
}
