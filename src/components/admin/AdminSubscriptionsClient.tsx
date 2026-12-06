'use client';

import { useState } from "react";
import { keepPreviousData } from "@tanstack/react-query";
import { Link } from "@/i18n/navigation";
import { useI18n } from "@/i18n/client";
import { AdSubscriptionStatus, useAdminGetAdSubscriptions } from "@/lib/api";
import { formatAdDate } from "@/lib/ads";
import { CampaignStatusBadge } from "@/components/ads/CampaignStatus";
import { AdminError, AdminTitle, NativeSelect, Pager, StripeLink, TableShell, TableSkeleton, td, th } from "@/components/admin/AdminShared";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 24;

export function AdminSubscriptionsClient() {
  const { t, intl } = useI18n();
  const s = t.adminAds.subscriptions;
  const [status, setStatus] = useState<AdSubscriptionStatus | "">("");
  const [page, setPage] = useState(1);
  const { data, isLoading, error, isFetching, refetch } = useAdminGetAdSubscriptions(
    { ...(status ? { status } : {}), page, limit: PAGE_SIZE },
    { query: { placeholderData: keepPreviousData } },
  );

  return (
    <div>
      <AdminTitle title={s.title} />
      <div className="mb-6">
        <NativeSelect
          id="subscription-status"
          label={s.status}
          value={status}
          onChange={(value) => {
            setStatus(value as AdSubscriptionStatus | "");
            setPage(1);
          }}
          options={[{ value: "", label: t.common.all }, ...Object.values(AdSubscriptionStatus).map((v) => ({ value: v, label: t.ads.subscriptionStatus[v] }))]}
        />
      </div>

      {isLoading ? (
        <TableSkeleton />
      ) : error || !data ? (
        <AdminError error={error} onRetry={() => refetch()} />
      ) : data.data.length === 0 ? (
        <p className="rounded-2xl border border-border bg-card px-6 py-12 text-center text-muted-foreground">{s.empty}</p>
      ) : (
        <>
          <TableShell minWidth={960}>
            <thead>
              <tr>
                <th scope="col" className={th}>{s.campaign}</th>
                <th scope="col" className={th}>{s.user}</th>
                <th scope="col" className={th}>{s.status}</th>
                <th scope="col" className={th}>{s.periodEnd}</th>
                <th scope="col" className={th}>{s.renewal}</th>
                <th scope="col" className={th}>{s.stripe}</th>
              </tr>
            </thead>
            <tbody className={cn(isFetching && "opacity-70")}>
              {data.data.map((sub) => (
                <tr key={sub.id}>
                  <td className={td}>
                    <Link href={`/admin/ads/${sub.campaign.id}`} className="font-medium underline-offset-4 hover:underline">{sub.campaign.headline}</Link>
                    <div className="mt-1"><CampaignStatusBadge status={sub.campaign.status} /></div>
                  </td>
                  <td className={td}>
                    <p>{sub.user.username ? `@${sub.user.username}` : "—"}</p>
                    <p className="text-xs text-muted-foreground">{sub.user.email}</p>
                  </td>
                  <td className={td}>
                    {t.ads.subscriptionStatus[sub.status]}
                    {sub.isCollectionPaused && <p className="text-xs text-amber-700">{t.ads.detail.billingPaused}</p>}
                    {!sub.livemode && <p className="text-xs text-muted-foreground">{t.adminAds.detail.testMode}</p>}
                  </td>
                  <td className={td}>{formatAdDate(sub.currentPeriodEnd, intl)}</td>
                  <td className={td}>{sub.cancelAtPeriodEnd ? t.adminAds.detail.renewalOff : t.adminAds.detail.renewalOn}</td>
                  <td className={td}><StripeLink kind="subscriptions" id={sub.stripeSubscriptionId} livemode={sub.livemode} /></td>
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
