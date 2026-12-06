'use client';

import { useState } from "react";
import { keepPreviousData } from "@tanstack/react-query";
import { Link } from "@/i18n/navigation";
import { useI18n } from "@/i18n/client";
import { AdPaymentStatus, useAdminGetAdPayments } from "@/lib/api";
import { formatAdDate, formatAmount, toCents } from "@/lib/ads";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PaymentStatusBadge } from "@/components/ads/CampaignDetailClient";
import { AdminError, AdminTitle, NativeSelect, Pager, StripeLink, TableShell, TableSkeleton, td, th } from "@/components/admin/AdminShared";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 24;
const UUID = /^[0-9a-f-]{36}$/i;

export function AdminPaymentsClient() {
  const { t, intl } = useI18n();
  const p = t.adminAds.payments;
  const [status, setStatus] = useState<AdPaymentStatus | "">("");
  const [campaignId, setCampaignId] = useState("");
  const [userId, setUserId] = useState("");
  const [page, setPage] = useState(1);
  // Ids are only sent once they look complete, so typing doesn't spam 400s.
  const campaign = campaignId.trim();
  const user = userId.trim();
  const { data, isLoading, error, isFetching, refetch } = useAdminGetAdPayments(
    {
      ...(status ? { status } : {}),
      ...(UUID.test(campaign) ? { campaignId: campaign } : {}),
      ...(UUID.test(user) ? { userId: user } : {}),
      page,
      limit: PAGE_SIZE,
    },
    { query: { placeholderData: keepPreviousData } },
  );

  return (
    <div>
      <AdminTitle title={p.title} />
      <div className="mb-6 flex flex-wrap items-end gap-4">
        <NativeSelect
          id="payment-status"
          label={p.status}
          value={status}
          onChange={(value) => {
            setStatus(value as AdPaymentStatus | "");
            setPage(1);
          }}
          options={[{ value: "", label: t.common.all }, ...Object.values(AdPaymentStatus).map((s) => ({ value: s, label: t.ads.paymentStatus[s] }))]}
        />
        <div className="space-y-1.5">
          <Label htmlFor="payment-campaign" className="text-xs">{p.campaignId}</Label>
          <Input id="payment-campaign" value={campaignId} onChange={(e) => { setCampaignId(e.target.value); setPage(1); }} className="h-9 w-80 font-mono text-xs" placeholder="00000000-0000-…" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="payment-user" className="text-xs">{p.userId}</Label>
          <Input id="payment-user" value={userId} onChange={(e) => { setUserId(e.target.value); setPage(1); }} className="h-9 w-80 font-mono text-xs" placeholder="00000000-0000-…" />
        </div>
      </div>

      {isLoading ? (
        <TableSkeleton />
      ) : error || !data ? (
        <AdminError error={error} onRetry={() => refetch()} />
      ) : data.data.length === 0 ? (
        <p className="rounded-2xl border border-border bg-card px-6 py-12 text-center text-muted-foreground">{p.empty}</p>
      ) : (
        <>
          <TableShell minWidth={1000}>
            <thead>
              <tr>
                <th scope="col" className={th}>{p.date}</th>
                <th scope="col" className={th}>{p.campaign}</th>
                <th scope="col" className={th}>{p.user}</th>
                <th scope="col" className={th}>{p.status}</th>
                <th scope="col" className={cn(th, "text-right")}>{p.amount}</th>
                <th scope="col" className={cn(th, "text-right")}>{p.refunded}</th>
                <th scope="col" className={th}>{p.stripe}</th>
              </tr>
            </thead>
            <tbody className={cn(isFetching && "opacity-70")}>
              {data.data.map((payment) => (
                <tr key={payment.id}>
                  <td className={td}>
                    {formatAdDate(payment.paidAt ?? payment.createdAt, intl, true)}
                    <p className="text-xs text-muted-foreground">
                      {payment.billingReason === "CHECKOUT" ? t.ads.payments.reasonCheckout : t.ads.payments.reasonRenewal}
                      {!payment.livemode && ` · ${t.adminAds.detail.testMode}`}
                    </p>
                  </td>
                  <td className={td}>
                    <Link href={`/admin/ads/${payment.campaignId}`} className="underline-offset-4 hover:underline">
                      {payment.campaign?.headline ?? payment.campaignId}
                    </Link>
                    {payment.campaign?.placement && <p className="text-xs text-muted-foreground">{payment.campaign.placement.key}</p>}
                  </td>
                  <td className={td}>
                    <p>{payment.user?.username ? `@${payment.user.username}` : "—"}</p>
                    <p className="text-xs text-muted-foreground">{payment.user?.email}</p>
                  </td>
                  <td className={td}>
                    <PaymentStatusBadge status={payment.status} />
                    {payment.failureReason && <p className="mt-1 max-w-48 text-xs text-muted-foreground">{payment.failureReason}</p>}
                  </td>
                  <td className={cn(td, "text-right font-mono tabular-nums")}>{formatAmount(payment.amount, payment.currency, intl)}</td>
                  <td className={cn(td, "text-right font-mono tabular-nums")}>
                    {(toCents(payment.amountRefunded) ?? 0) > 0 ? formatAmount(payment.amountRefunded, payment.currency, intl) : "—"}
                  </td>
                  <td className={cn(td, "space-y-0.5")}>
                    <div><StripeLink kind="payments" id={payment.stripePaymentIntentId} livemode={payment.livemode} /></div>
                    {payment.stripeInvoiceId && <div><StripeLink kind="invoices" id={payment.stripeInvoiceId} livemode={payment.livemode} /></div>}
                    {payment.stripeSubscriptionId && <div><StripeLink kind="subscriptions" id={payment.stripeSubscriptionId} livemode={payment.livemode} /></div>}
                  </td>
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
