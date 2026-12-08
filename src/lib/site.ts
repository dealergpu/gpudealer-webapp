import { getListings, ListingStatus, type Listing } from "@/lib/api";
import { DEFAULT_LOCALE, localizePath, type Locale } from "@/i18n/config";

/** Canonical origin used for sitemap, robots, canonical URLs and structured data. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://gpudealer.com").replace(/\/$/, "");

export const SITE_NAME = "GPUDealer";
export const SITE_DESCRIPTION =
  "GPUDealer — used GPUs, AI servers, memory and compute hardware. Find. Sell. Request.";

/** The company that operates GPUDealer — named on the legal pages. */
export const LEGAL_ENTITY = "Merchkart Inc.";
export const CONTACT_EMAILS = ["contact@gpudealer.com", "dealergpu@gmail.com"] as const;

/**
 * Accounts that see the admin panel (`/admin`). This only hides the UI —
 * the API enforces admin access on its own (ADMIN role + session).
 * Override with a comma-separated NEXT_PUBLIC_ADMIN_EMAILS.
 */
export const ADMIN_EMAILS: readonly string[] = (process.env.NEXT_PUBLIC_ADMIN_EMAILS || "dealergpu@gmail.com")
  .split(",")
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean);

export function isAdminEmail(email: string | null | undefined): boolean {
  return !!email && ADMIN_EMAILS.includes(email.trim().toLowerCase());
}

/**
 * schema.org BreadcrumbList for a trail of site paths, e.g. [["Compute", "/compute"]].
 * URLs point at the given locale's version of each page.
 */
export function breadcrumbJsonLd(trail: [name: string, path: string][], locale: Locale = DEFAULT_LOCALE) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: [[SITE_NAME, "/"] as const, ...trail].map(([name, path], i) => {
      const href = localizePath(path, locale);
      return { "@type": "ListItem", position: i + 1, name, item: `${SITE_URL}${href === "/" ? "" : href}` };
    }),
  };
}

const PAGE_SIZE = 100; // API maximum
const MAX_PAGES = 400; // 40k listings
const PARALLEL_PAGES = 10; // API pages fetched at once

/** Published listings per child sitemap (×2 URLs, one per language). */
export const LISTINGS_PER_SITEMAP = 1000;
const PAGES_PER_SITEMAP = LISTINGS_PER_SITEMAP / PAGE_SIZE;

/** Number of published listings, or null if the API call failed. */
export async function countPublishedListings(): Promise<number | null> {
  try {
    const res = await getListings({ status: ListingStatus.PUBLISHED, limit: 1, page: 1 });
    return res.pagination.total;
  } catch {
    return null;
  }
}

/**
 * Published listings on API pages [firstPage, firstPage + pageCount), fetched
 * in parallel batches. Pages that fail are skipped, so callers get whatever
 * could be fetched.
 */
async function getPublishedListingPages(firstPage: number, pageCount: number): Promise<Listing[]> {
  const listings: Listing[] = [];
  for (let offset = 0; offset < pageCount; offset += PARALLEL_PAGES) {
    const pages = Array.from({ length: Math.min(PARALLEL_PAGES, pageCount - offset) }, (_, i) => firstPage + offset + i);
    const results = await Promise.allSettled(
      pages.map((page) => getListings({ status: ListingStatus.PUBLISHED, limit: PAGE_SIZE, page })),
    );
    for (const result of results) if (result.status === "fulfilled") listings.push(...result.value.data);
  }
  return listings;
}

/** The published listings for one child sitemap (`chunk` starts at 0). */
export function getPublishedListingsForSitemap(chunk: number): Promise<Listing[]> {
  return getPublishedListingPages(chunk * PAGES_PER_SITEMAP + 1, PAGES_PER_SITEMAP);
}

/**
 * Every published listing (up to MAX_PAGES pages), paged through the public
 * API. Used by llms.txt and city pages; returns whatever it managed to fetch
 * if a page fails.
 */
export async function getAllPublishedListings(): Promise<Listing[]> {
  let first;
  try {
    first = await getListings({ status: ListingStatus.PUBLISHED, limit: PAGE_SIZE, page: 1 });
  } catch {
    return [];
  }
  const remaining = Math.min(first.pagination.totalPages, MAX_PAGES) - 1;
  return remaining > 0 ? [...first.data, ...(await getPublishedListingPages(2, remaining))] : first.data;
}
