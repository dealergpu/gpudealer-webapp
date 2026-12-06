import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getI18n, localizedRedirect } from "@/i18n/server";
import { getUser } from "@/lib/supabase/server";
import { signInPath } from "@/lib/auth-redirect";
import { isAdminEmail } from "@/lib/site";
import { PageHeader } from "@/components/layout/PageHeader";
import { AdminNav } from "@/components/admin/AdminShared";

// Per-request session check; never cached, never indexed.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.adminAds.metaTitle, robots: { index: false, follow: false } };
}

/**
 * Only hides the UI: non-admin accounts get a 404 so the panel's existence
 * isn't revealed. The API enforces admin access on its own (ADMIN role +
 * browser session) for every /admin/ads call.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser();
  if (!user) {
    await localizedRedirect(signInPath("/admin"));
  }
  if (!isAdminEmail(user?.email)) {
    notFound();
  }
  const { t } = await getI18n();

  return (
    <>
      <PageHeader eyebrow={t.adminAds.eyebrow} title={t.adminAds.title}>
        <AdminNav />
      </PageHeader>
      <div className="container mx-auto px-4 py-10 sm:px-6 lg:px-8">{children}</div>
    </>
  );
}
