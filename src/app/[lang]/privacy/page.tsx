import type { Metadata } from "next";
import { alternatesFor, getI18n, localizedHref } from "@/i18n/server";
import { LegalPage } from "@/components/legal/LegalPage";
import { SITE_NAME } from "@/lib/site";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  const p = t.privacyPolicy;
  return {
    title: p.metaTitle,
    description: p.description,
    alternates: await alternatesFor("/privacy"),
    openGraph: { title: `${p.metaTitle} | ${SITE_NAME}`, description: p.description, url: await localizedHref("/privacy") },
  };
}

export default async function PrivacyPolicyPage() {
  const { t } = await getI18n();
  return <LegalPage path="/privacy" copy={t.privacyPolicy} />;
}
