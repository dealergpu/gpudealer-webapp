'use client';

import { Link } from "@/i18n/navigation";
import { useI18n } from "@/i18n/client";
import { AdCampaignStatus, useGetMyAdCampaign } from "@/lib/api";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { AdCampaignForm } from "@/components/ads/AdCampaignForm";
import { apiStatus } from "@/components/ads/use-ad-error";

export function CampaignMessage({ title, body, action }: { title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-3xl border border-border bg-card px-6 py-16 text-center">
      <p className="font-display text-3xl">{title}</p>
      {body && <p className="mx-auto mt-2 max-w-md text-muted-foreground">{body}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function EditCampaignClient({ id }: { id: string }) {
  const { t } = useI18n();
  const d = t.ads.detail;
  const { data, isLoading, error, refetch } = useGetMyAdCampaign(id);
  const campaign = data?.data;

  return (
    <>
      <PageHeader eyebrow={t.ads.form.eyebrow} title={t.ads.form.editTitle} description={campaign?.headline} />
      <div className="container mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
        {isLoading ? (
          <div className="h-96 animate-pulse rounded-3xl bg-muted" aria-busy="true" />
        ) : apiStatus(error) === 404 ? (
          <CampaignMessage
            title={d.notFound}
            body={d.notFoundBody}
            action={<Button asChild variant="outline"><Link href="/advertise/campaigns">{d.backToAds}</Link></Button>}
          />
        ) : error || !campaign ? (
          <CampaignMessage title={d.loadFailed} action={<Button variant="outline" onClick={() => refetch()}>{t.common.tryAgain}</Button>} />
        ) : campaign.status === AdCampaignStatus.CANCELLED ? (
          <CampaignMessage
            title={t.ads.form.cancelledNotEditable}
            action={<Button asChild variant="outline"><Link href={`/advertise/campaigns/${campaign.id}`}>{t.common.back}</Link></Button>}
          />
        ) : (
          <AdCampaignForm key={campaign.updatedAt} mode={{ kind: "edit", campaign }} />
        )}
      </div>
    </>
  );
}
