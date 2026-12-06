'use client';

import { useState } from "react";
import { keepPreviousData } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { zhCN } from "date-fns/locale";
import { Link } from "@/i18n/navigation";
import { useI18n } from "@/i18n/client";
import { AdBillingType, AdCampaignStatus, useAdminGetAdCampaigns, useAdminGetAdPlacements } from "@/lib/api";
import { formatAdDate, formatAmount } from "@/lib/ads";
import { CampaignStatusBadge, DeliveryLabel, useBillingLabel } from "@/components/ads/CampaignStatus";
import { AdminError, AdminTitle, NativeSelect, Pager, TableShell, TableSkeleton, td, th } from "@/components/admin/AdminShared";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 24;

export function useRelativeTime() {
  const { locale } = useI18n();
  return (iso: string | null | undefined) =>
    iso ? formatDistanceToNow(new Date(iso), { addSuffix: true, locale: locale === "zh" ? zhCN : undefined }) : "—";
}

export function AdminCampaignsClient() {
  const { t, intl } = useI18n();
  const a = t.adminAds.campaigns;
  const billingLabel = useBillingLabel();
  const relative = useRelativeTime();
  const [status, setStatus] = useState<AdCampaignStatus | "ALL">(AdCampaignStatus.PENDING_REVIEW);
  const [placement, setPlacement] = useState("");
  const [billingType, setBillingType] = useState<AdBillingType | "">("");
  const [page, setPage] = useState(1);
  const placements = useAdminGetAdPlacements();
  const { data, isLoading, error, isFetching, refetch } = useAdminGetAdCampaigns(
    {
      ...(status !== "ALL" ? { status } : {}),
      ...(placement ? { placement } : {}),
      ...(billingType ? { billingType } : {}),
      page,
      limit: PAGE_SIZE,
    },
    { query: { placeholderData: keepPreviousData } },
  );
  const reviewQueue = status === AdCampaignStatus.PENDING_REVIEW;
  const filter = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPage(1);
  };

  return (
    <div>
      <AdminTitle title={reviewQueue ? a.queueTitle : a.title} description={reviewQueue ? a.queueHint : undefined} />

      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label={a.statusFilter}>
        {[AdCampaignStatus.PENDING_REVIEW, "ALL" as const, ...Object.values(AdCampaignStatus).filter((s) => s !== AdCampaignStatus.PENDING_REVIEW)].map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={status === value}
            onClick={() => filter(setStatus)(value)}
            className={cn(
              "rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              status === value ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {value === "ALL" ? t.common.all : t.ads.status[value]}
          </button>
        ))}
      </div>

      <div className="mb-6 flex flex-wrap gap-4">
        <NativeSelect
          id="filter-placement"
          label={a.placement}
          value={placement}
          onChange={filter(setPlacement)}
          options={[{ value: "", label: t.common.all }, ...(placements.data?.data ?? []).map((p) => ({ value: p.key, label: p.name }))]}
        />
        <NativeSelect
          id="filter-billing"
          label={a.billingType}
          value={billingType}
          onChange={(value) => filter(setBillingType)(value as AdBillingType | "")}
          options={[
            { value: "", label: t.common.all },
            { value: AdBillingType.ONE_TIME, label: t.ads.oneTimeGroup },
            { value: AdBillingType.SUBSCRIPTION, label: t.ads.subscriptionGroup },
          ]}
        />
      </div>

      {isLoading ? (
        <TableSkeleton />
      ) : error || !data ? (
        <AdminError error={error} onRetry={() => refetch()} />
      ) : data.data.length === 0 ? (
        <p className="rounded-2xl border border-border bg-card px-6 py-12 text-center text-muted-foreground">
          {reviewQueue ? a.queueEmpty : a.empty}
        </p>
      ) : (
        <>
          <TableShell minWidth={860}>
            <thead>
              <tr>
                <th scope="col" className={th}>{a.ad}</th>
                <th scope="col" className={th}>{a.advertiser}</th>
                <th scope="col" className={th}>{a.placement}</th>
                <th scope="col" className={th}>{a.status}</th>
                <th scope="col" className={th}>{reviewQueue ? a.waiting : a.created}</th>
                <th scope="col" className={cn(th, "text-right")}>{a.total}</th>
              </tr>
            </thead>
            <tbody className={cn(isFetching && "opacity-70")}>
              {data.data.map((campaign) => (
                <tr key={campaign.id} className="hover:bg-muted/40">
                  <td className={td}>
                    <Link href={`/admin/ads/${campaign.id}`} className="flex items-center gap-3 font-medium underline-offset-4 hover:underline">
                      <img src={campaign.backgroundImageUrl} alt="" className="h-10 w-16 shrink-0 rounded-md bg-muted object-cover" loading="lazy" />
                      <span className="line-clamp-2">{campaign.headline}</span>
                    </Link>
                  </td>
                  <td className={td}>
                    <p>{campaign.advertiser.username ? `@${campaign.advertiser.username}` : "—"}</p>
                    <p className="text-xs text-muted-foreground">{campaign.advertiser.companyName ?? campaign.advertiser.email}</p>
                  </td>
                  <td className={td}>
                    <p>{campaign.placement.name}</p>
                    <p className="text-xs text-muted-foreground">{billingLabel(campaign)}</p>
                  </td>
                  <td className={td}>
                    <CampaignStatusBadge status={campaign.status} />
                    <DeliveryLabel campaign={campaign} className="mt-1 flex" />
                  </td>
                  <td className={td}>
                    {reviewQueue ? (
                      <span title={formatAdDate(campaign.submittedAt, intl, true)}>{relative(campaign.submittedAt)}</span>
                    ) : (
                      formatAdDate(campaign.createdAt, intl)
                    )}
                  </td>
                  <td className={cn(td, "text-right font-mono tabular-nums")}>{formatAmount(campaign.totalAmount, campaign.currency, intl)}</td>
                </tr>
              ))}
            </tbody>
          </TableShell>
          <Pager page={page} totalPages={data.pagination.totalPages} onChange={setPage} disabled={isFetching} />
        </>
      )}
    </div>
  );
}
