import type { MetadataRoute } from "next";
import type { Listing } from "@/lib/api";
import {
  countPublishedListings,
  getPublishedListingsForSitemap,
  LISTINGS_PER_SITEMAP,
  SITE_URL,
} from "@/lib/site";
import { listingPath } from "@/lib/listing-path";
import { CITY_PAGES } from "@/lib/cities";
import { GPU_PAGES, getAllComputeProviders, hasGpuPricing, isProviderIndexable } from "@/lib/compute";
import { HTML_LANG, LOCALES, localizePath } from "@/i18n/config";

// Split into child sitemaps so each one is small and fast — building the
// whole inventory in one response took ~8s, and Search Console gave up on it
// ("Sitemap could not be read"). /sitemap.xml is the index that lists them
// (src/app/sitemap.xml/route.ts); children are served at
// /sitemaps/sitemap/{id}.xml:
//   pages.xml        static, city and compute pages
//   listings-N.xml   LISTINGS_PER_SITEMAP published listings each (N from 1)
//
// Rebuilt per request: there's no ISR cache on Cloudflare (see app/[lang]/page.tsx),
// so a cached sitemap would stay frozen at build-time inventory.
export const dynamic = "force-dynamic";

const PAGES_ID = "pages";
const LISTINGS_PREFIX = "listings-";

const CATEGORY_PAGES = ["GPU", "SERVER", "MEMORY"];

const absolute = (href: string) => (href === "/" ? SITE_URL : `${SITE_URL}${href}`);

/** One sitemap entry per locale for an unprefixed path, cross-linked with hreflang. */
function inAllLocales(entry: Omit<MetadataRoute.Sitemap[number], "url"> & { path: string }): MetadataRoute.Sitemap {
  const { path, ...rest } = entry;
  const languages = Object.fromEntries(LOCALES.map((locale) => [HTML_LANG[locale], absolute(localizePath(path, locale))]));
  return LOCALES.map((locale) => ({
    ...rest,
    url: absolute(localizePath(path, locale)),
    alternates: { languages: { ...languages, "x-default": absolute(path) } },
  }));
}

/** Child sitemap ids, in the order the index lists them. */
export async function generateSitemaps(): Promise<{ id: string }[]> {
  // If the count fails, still list one listings sitemap rather than none.
  const total = (await countPublishedListings()) ?? 1;
  const chunks = Math.max(1, Math.ceil(total / LISTINGS_PER_SITEMAP));
  return [{ id: PAGES_ID }, ...Array.from({ length: chunks }, (_, i) => ({ id: `${LISTINGS_PREFIX}${i + 1}` }))];
}

export default async function sitemap({ id }: { id: Promise<string> }): Promise<MetadataRoute.Sitemap> {
  const sitemapId = await id;
  if (sitemapId === PAGES_ID) return (await staticPages()).flatMap(inAllLocales);
  const chunk = Number(sitemapId.slice(LISTINGS_PREFIX.length)) - 1;
  const listings = await getPublishedListingsForSitemap(chunk);
  return listings.map(listingEntry).flatMap(inAllLocales);
}

function listingEntry(listing: Listing) {
  const images = [...(listing.images ?? [])]
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .map((image) => image.url);
  return {
    path: listingPath(listing),
    lastModified: new Date(listing.updatedAt ?? listing.createdAt),
    changeFrequency: "daily" as const,
    priority: 0.7,
    ...(images.length ? { images } : {}),
  };
}

async function staticPages() {
  const now = new Date();
  const [computeProviders, gpuPagesWithPrices] = await Promise.all([
    getAllComputeProviders(),
    Promise.all(GPU_PAGES.map(async (gpu) => ((await hasGpuPricing(gpu.slug)) ? gpu : null))),
  ]);

  return [
    { path: "/", lastModified: now, changeFrequency: "daily" as const, priority: 1 },
    { path: "/gpus", lastModified: now, changeFrequency: "hourly" as const, priority: 0.9 },
    ...CATEGORY_PAGES.map((category) => ({
      path: `/gpus?category=${category}`,
      lastModified: now,
      changeFrequency: "daily" as const,
      priority: 0.8,
    })),
    { path: "/gpus-by-city", lastModified: now, changeFrequency: "daily" as const, priority: 0.8 },
    ...CITY_PAGES.map((city) => ({
      path: `/${city.slug}`,
      lastModified: now,
      changeFrequency: "daily" as const,
      priority: 0.8,
    })),
    ...["/compute", "/compute/gpu-cloud", "/compute/inference", "/compute/providers"].map((path) => ({
      path,
      lastModified: now,
      changeFrequency: "daily" as const,
      priority: 0.8,
    })),
    ...gpuPagesWithPrices.flatMap((gpu) =>
      gpu ? [{ path: `/compute/gpu-cloud/${gpu.slug}`, lastModified: now, changeFrequency: "daily" as const, priority: 0.7 }] : [],
    ),
    // Same rule as the provider page's robots meta. /compute/compare is
    // user-built (`?ids=`) and noindex, so it's never listed.
    ...computeProviders.filter(isProviderIndexable).map((provider) => ({
      path: `/compute/providers/${provider.slug}`,
      lastModified: new Date(provider.updatedAt),
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
    { path: "/compute/request", lastModified: now, changeFrequency: "yearly" as const, priority: 0.4 },
    { path: "/advertise", lastModified: now, changeFrequency: "weekly" as const, priority: 0.5 },
    ...["/return-policy", "/privacy", "/terms"].map((path) => ({
      path,
      lastModified: now,
      changeFrequency: "yearly" as const,
      priority: 0.3,
    })),
  ];
}
