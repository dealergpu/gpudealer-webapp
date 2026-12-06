import type { Metadata } from "next";
import { getI18n, localizedRedirect } from "@/i18n/server";
import { getUser } from "@/lib/supabase/server";
import { signInPath } from "@/lib/auth-redirect";
import { CampaignDetailClient } from "@/components/ads/CampaignDetailClient";

// Gated on a per-request session check — never statically cache this route.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.ads.detail.metaTitle, robots: { index: false, follow: false } };
}

export default async function CampaignPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ checkout?: string | string[] }>;
}) {
  const [{ id }, { checkout }] = await Promise.all([params, searchParams]);
  const user = await getUser();
  if (!user) {
    await localizedRedirect(signInPath(`/advertise/campaigns/${encodeURIComponent(id)}`));
  }
  const checkoutState = checkout === "success" || checkout === "cancelled" ? checkout : null;
  return <CampaignDetailClient id={id} checkout={checkoutState} />;
}
