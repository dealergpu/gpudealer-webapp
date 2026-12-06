import type { Metadata } from "next";
import { getI18n, localizedRedirect } from "@/i18n/server";
import { getUser } from "@/lib/supabase/server";
import { signInPath } from "@/lib/auth-redirect";
import { PageHeader } from "@/components/layout/PageHeader";
import { AdCampaignForm } from "@/components/ads/AdCampaignForm";

// Gated on a per-request session check — never statically cache this route.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.ads.form.createTitle, robots: { index: false, follow: false } };
}

export default async function NewAdPage({ searchParams }: { searchParams: Promise<{ plan?: string | string[] }> }) {
  const { plan } = await searchParams;
  const planId = typeof plan === "string" && /^[\w-]{1,64}$/.test(plan) ? plan : undefined;
  const user = await getUser();
  if (!user) {
    await localizedRedirect(signInPath(planId ? `/advertise/new?plan=${planId}` : "/advertise/new"));
  }
  const { t } = await getI18n();

  return (
    <>
      <PageHeader eyebrow={t.ads.form.eyebrow} title={t.ads.form.createTitle} description={t.ads.form.createIntro} />
      <div className="container mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <AdCampaignForm mode={{ kind: "create", initialPlanId: planId }} />
      </div>
    </>
  );
}
