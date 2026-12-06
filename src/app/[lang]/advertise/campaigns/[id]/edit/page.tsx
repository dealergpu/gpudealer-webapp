import type { Metadata } from "next";
import { getI18n, localizedRedirect } from "@/i18n/server";
import { getUser } from "@/lib/supabase/server";
import { signInPath } from "@/lib/auth-redirect";
import { EditCampaignClient } from "@/components/ads/EditCampaignClient";

// Gated on a per-request session check — never statically cache this route.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.ads.form.editTitle, robots: { index: false, follow: false } };
}

export default async function EditCampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getUser();
  if (!user) {
    await localizedRedirect(signInPath(`/advertise/campaigns/${encodeURIComponent(id)}/edit`));
  }
  return <EditCampaignClient id={id} />;
}
