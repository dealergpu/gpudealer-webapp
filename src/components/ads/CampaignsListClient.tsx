'use client';

import { useState } from "react";
import { keepPreviousData } from "@tanstack/react-query";
import { Megaphone, Plus } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { useI18n } from "@/i18n/client";
import { AdCampaignStatus, useGetMyAdCampaigns, type AdCampaign } from "@/lib/api";
import { formatAdDate, formatAmount } from "@/lib/ads";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { CampaignStatusBadge, DeliveryLabel, useBillingLabel } from "@/components/ads/CampaignStatus";
import { CampaignMessage } from "@/components/ads/EditCampaignClient";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 24;

function CampaignRow({ campaign }: { campaign: AdCampaign }) {
  const { t, intl } = useI18n();
  const c = t.ads.campaigns;
  const billing = useBillingLabel();
  return (
    <li className="group relative flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 transition-colors hover:border-foreground/25 sm:flex-row sm:items-center">
      <img src={campaign.backgroundImageUrl} alt="" className="aspect-[2/1] w-full rounded-xl bg-muted object-cover sm:w-40" loading="lazy" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <CampaignStatusBadge status={campaign.status} />
          <DeliveryLabel campaign={campaign} />
        </div>
        <h2 className="mt-2 truncate font-semibold">
          {/* Stretched link: the whole row is clickable, one focus stop. */}
          <Link href={`/advertise/campaigns/${campaign.id}`} className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring">
            {campaign.headline}
          </Link>
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">{campaign.placement.name}</p>
      </div>
      <dl className="grid grid-cols-3 gap-4 text-xs sm:w-[26rem] sm:shrink-0">
        <div>
          <dt className="text-muted-foreground">{c.schedule}</dt>
          <dd className="mt-0.5 tabular-nums">
            {campaign.startsAt ? `${formatAdDate(campaign.startsAt, intl)} – ${formatAdDate(campaign.endsAt, intl)}` : c.notScheduled}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{c.billing}</dt>
          <dd className="mt-0.5">{billing(campaign)}</dd>
        </div>
        <div className="text-right">
          <dt className="text-muted-foreground">{c.total}</dt>
          <dd className="mt-0.5 font-semibold tabular-nums">{formatAmount(campaign.totalAmount, campaign.currency, intl)}</dd>
        </div>
      </dl>
    </li>
  );
}

export function CampaignsListClient({ initialStatus }: { initialStatus: AdCampaignStatus | null }) {
  const { t } = useI18n();
  const c = t.ads.campaigns;
  const router = useRouter();
  const [status, setStatus] = useState<AdCampaignStatus | null>(initialStatus);
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, isFetching, refetch } = useGetMyAdCampaigns(
    { ...(status ? { status } : {}), page, limit: PAGE_SIZE },
    { query: { placeholderData: keepPreviousData } },
  );
  const totalPages = data?.pagination.totalPages ?? 1;

  const chooseStatus = (next: AdCampaignStatus | null) => {
    setStatus(next);
    setPage(1);
    router.replace(next ? `/advertise/campaigns?status=${next}` : "/advertise/campaigns", { scroll: false });
  };

  return (
    <>
      <PageHeader eyebrow={c.eyebrow} title={c.title} description={c.description}>
        <Button asChild variant="accent" size="lg">
          <Link href="/advertise/new">
            <Plus className="h-4 w-4" />
            {t.ads.landing.createCta}
          </Link>
        </Button>
      </PageHeader>

      <div className="container mx-auto px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap gap-2" role="group" aria-label={c.filterLabel}>
          {[null, ...Object.values(AdCampaignStatus)].map((value) => (
            <button
              key={value ?? "all"}
              type="button"
              aria-pressed={status === value}
              onClick={() => chooseStatus(value)}
              className={cn(
                "rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                status === value ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {value ? t.ads.status[value] : t.common.all}
            </button>
          ))}
        </div>

        {isLoading ? (
          <ul className="space-y-3" aria-busy="true">
            {Array.from({ length: 4 }, (_, i) => <li key={i} className="h-28 animate-pulse rounded-2xl bg-muted" />)}
          </ul>
        ) : isError || !data ? (
          <CampaignMessage title={c.loadFailed} action={<Button variant="outline" onClick={() => refetch()}>{t.common.tryAgain}</Button>} />
        ) : data.data.length === 0 ? (
          <div className="flex flex-col items-center rounded-3xl border border-border bg-card px-6 py-16 text-center">
            <Megaphone className="mb-4 h-8 w-8 text-muted-foreground" aria-hidden />
            <p className="font-display text-3xl">{status ? c.emptyFiltered : c.emptyTitle}</p>
            {!status && <p className="mt-2 max-w-md text-muted-foreground">{c.emptyBody}</p>}
            <Button asChild variant="accent" className="mt-6">
              <Link href="/advertise/new">{t.ads.landing.createCta}</Link>
            </Button>
          </div>
        ) : (
          <>
            <ul className={cn("space-y-3", isFetching && "opacity-70")}>
              {data.data.map((campaign) => <CampaignRow key={campaign.id} campaign={campaign} />)}
            </ul>
            {totalPages > 1 && (
              <nav aria-label={t.search.pagination} className="mt-10 flex items-center justify-center gap-3">
                <Button variant="outline" onClick={() => setPage(page - 1)} disabled={page <= 1 || isFetching}>{t.common.previous}</Button>
                <span className="px-2 font-mono text-xs text-muted-foreground">{page} / {totalPages}</span>
                <Button variant="outline" onClick={() => setPage(page + 1)} disabled={page >= totalPages || isFetching}>{t.common.next}</Button>
              </nav>
            )}
          </>
        )}
      </div>
    </>
  );
}
