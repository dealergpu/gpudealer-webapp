import type { Metadata } from "next";
import { getI18n, localizedRedirect } from "@/i18n/server";
import { getUser } from "@/lib/supabase/server";
import { signInPath } from "@/lib/auth-redirect";
import { AdCampaignStatus } from "@/lib/api";
import { CampaignsListClient } from "@/components/ads/CampaignsListClient";

// Gated on a per-request session check — never statically cache this route.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.ads.campaigns.title, robots: { index: false, follow: false } };
}

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<{ status?: string | string[] }> }) {
  const user = await getUser();
  if (!user) {
    await localizedRedirect(signInPath("/advertise/campaigns"));
  }
  const { status } = await searchParams;
  const initialStatus = Object.values(AdCampaignStatus).find((value) => value === status) ?? null;
  return <CampaignsListClient initialStatus={initialStatus} />;
}
