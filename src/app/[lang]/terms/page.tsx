import type { Metadata } from "next";
import { alternatesFor, getI18n, localizedHref } from "@/i18n/server";
import { LegalPage } from "@/components/legal/LegalPage";
import { SITE_NAME } from "@/lib/site";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  const s = t.termsOfService;
  return {
    title: s.metaTitle,
    description: s.description,
    alternates: await alternatesFor("/terms"),
    openGraph: { title: `${s.metaTitle} | ${SITE_NAME}`, description: s.description, url: await localizedHref("/terms") },
  };
}

export default async function TermsOfServicePage() {
  const { t } = await getI18n();
  return <LegalPage path="/terms" copy={t.termsOfService} />;
}
