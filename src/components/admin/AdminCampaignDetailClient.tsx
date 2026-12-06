'use client';

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ExternalLink, Loader2 } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import {
  AdCampaignStatus,
  AdPauseSource,
  AdminAdStatusUpdateStatus,
  adminUpdateAdCampaignStatus,
  getAdminGetAdCampaignQueryKey,
  getAdminGetAdCampaignsQueryKey,
  useAdminGetAdCampaign,
  useAdminGetAdCampaignStats,
  useAdminGetAdPlacements,
  type AdminAdCampaignDetail,
  type AdminAdCampaignDetailResponse,
  type AdminAdStatusUpdate,
} from "@/lib/api";
import { PLACEMENT_HOMEPAGE, domainOf, formatAdDate, formatAmount, formatDuration, hasStats, toCents } from "@/lib/ads";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AdCreative } from "@/components/ads/AdCreative";
import { CampaignStatusBadge, DeliveryLabel, useBillingLabel } from "@/components/ads/CampaignStatus";
import { Facts, Panel, PaymentStatusBadge, useDurationLabel } from "@/components/ads/CampaignDetailClient";
import { StatsPanel, useStatsRange } from "@/components/ads/StatsPanel";
import { useAdErrorHandler } from "@/components/ads/use-ad-error";
import { AdminError, StripeLink, TableShell, td, th } from "@/components/admin/AdminShared";
import { useRelativeTime } from "@/components/admin/AdminCampaignsClient";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

type ActionKey = "approve" | "reject" | "pause" | "resume" | "takeOver" | "cancel";

const TARGET: Record<ActionKey, AdminAdStatusUpdateStatus> = {
  approve: AdminAdStatusUpdateStatus.ACTIVE,
  reject: AdminAdStatusUpdateStatus.REJECTED,
  pause: AdminAdStatusUpdateStatus.PAUSED,
  resume: AdminAdStatusUpdateStatus.ACTIVE,
  takeOver: AdminAdStatusUpdateStatus.PAUSED,
  cancel: AdminAdStatusUpdateStatus.CANCELLED,
};

/** Allowed admin transitions (§6.3). The API enforces them; this picks the buttons. */
function availableActions(campaign: AdminAdCampaignDetail): ActionKey[] {
  switch (campaign.status) {
    case AdCampaignStatus.PENDING_REVIEW:
      return ["approve", "reject", "cancel"];
    case AdCampaignStatus.ACTIVE:
      return ["pause", "cancel"];
    case AdCampaignStatus.PAUSED:
      return campaign.pauseSource === AdPauseSource.ADVERTISER ? ["resume", "takeOver", "cancel"] : ["resume", "cancel"];
    case AdCampaignStatus.REJECTED:
      return ["approve", "cancel"];
    case AdCampaignStatus.DRAFT:
    case AdCampaignStatus.PENDING_PAYMENT:
      return ["cancel"];
    default:
      return [];
  }
}

function ActionsPanel({ campaign }: { campaign: AdminAdCampaignDetail }) {
  const { t } = useI18n();
  const a = t.adminAds.detail;
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const handleError = useAdErrorHandler({ admin: true });
  const [notes, setNotes] = useState("");
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");
  const [creditPaused, setCreditPaused] = useState(true);
  const [busy, setBusy] = useState<ActionKey | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const actions = availableActions(campaign);

  const run = async (key: ActionKey) => {
    if (key === "reject" && !reason.trim()) {
      setReasonError(a.reasonRequired);
      return;
    }
    const body: AdminAdStatusUpdate = {
      status: TARGET[key],
      ...(notes.trim() ? { adminNotes: notes.trim() } : {}),
      ...(key === "reject" ? { rejectionReason: reason.trim() } : {}),
      ...(key === "resume" ? { creditPausedTime: creditPaused } : {}),
    };
    setBusy(key);
    try {
      const updated = await adminUpdateAdCampaignStatus(campaign.id, body);
      queryClient.setQueryData<AdminAdCampaignDetailResponse>(getAdminGetAdCampaignQueryKey(campaign.id), updated);
      void queryClient.invalidateQueries({ queryKey: getAdminGetAdCampaignsQueryKey() });
      toast({ title: fmt(a.done, { status: t.ads.status[updated.data.status] }) });
      setNotes("");
      setReason("");
    } catch (error) {
      const fields = handleError(error);
      if (fields?.rejectionReason) setReasonError(fields.rejectionReason);
      void queryClient.invalidateQueries({ queryKey: getAdminGetAdCampaignQueryKey(campaign.id) });
    } finally {
      setBusy(null);
    }
  };

  if (actions.length === 0) {
    return (
      <Panel title={a.actions}>
        <p className="text-sm text-muted-foreground">{a.noActions}</p>
      </Panel>
    );
  }

  const button = (key: ActionKey, variant: "accent" | "outline" | "default" | "destructive" = "outline") => (
    <Button
      key={key}
      variant={variant}
      disabled={busy != null}
      onClick={() => (key === "cancel" ? setConfirmCancel(true) : run(key))}
    >
      {busy === key && <Loader2 className="h-4 w-4 animate-spin" />}
      {a.action[key]}
    </Button>
  );

  return (
    <Panel title={a.actions}>
      <div className="space-y-5">
        {actions.includes("reject") && (
          <div className="space-y-1.5">
            <Label htmlFor="reject-reason">{a.rejectionReason}</Label>
            <Textarea
              id="reject-reason"
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setReasonError("");
              }}
              placeholder={a.rejectionPlaceholder}
              rows={3}
              aria-invalid={reasonError ? true : undefined}
              aria-describedby="reject-reason-hint"
            />
            <p id="reject-reason-hint" className={cn("text-xs", reasonError ? "text-destructive" : "text-muted-foreground")}>
              {reasonError || a.rejectionHint}
            </p>
          </div>
        )}
        {actions.includes("resume") && (
          <div className="flex items-center gap-2">
            <Checkbox id="credit-paused" checked={creditPaused} onCheckedChange={(value) => setCreditPaused(value === true)} />
            <Label htmlFor="credit-paused">{a.creditPaused}</Label>
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="admin-notes">
            {a.internalNote} <span className="font-normal text-muted-foreground">{t.common.optional}</span>
          </Label>
          <Textarea id="admin-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
          <p className="text-xs text-muted-foreground">{a.internalNoteHint}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {actions.includes("approve") && button("approve", "accent")}
          {actions.includes("reject") && button("reject", "destructive")}
          {actions.includes("pause") && button("pause")}
          {actions.includes("resume") && button("resume", "default")}
          {actions.includes("takeOver") && button("takeOver")}
          {actions.includes("cancel") && button("cancel")}
        </div>
      </div>

      <AlertDialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{a.cancelConfirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>{a.cancelConfirmBody}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.ads.detail.keep}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmCancel(false);
                void run("cancel");
              }}
            >
              {a.action.cancel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Panel>
  );
}

function AdminStats({ campaign }: { campaign: AdminAdCampaignDetail }) {
  const range = useStatsRange();
  const { data, isLoading, isError, refetch } = useAdminGetAdCampaignStats(campaign.id, range.params ?? undefined, {
    query: { enabled: range.params != null },
  });
  return <StatsPanel range={range} data={data?.data} isLoading={isLoading} isError={isError} onRetry={() => refetch()} currency={campaign.currency} />;
}

export function AdminCampaignDetailClient({ id }: { id: string }) {
  const { t, intl } = useI18n();
  const a = t.adminAds.detail;
  const d = t.ads.detail;
  const billingLabel = useBillingLabel();
  const duration = useDurationLabel();
  const relative = useRelativeTime();
  const { data, isLoading, error, refetch } = useAdminGetAdCampaign(id);
  const placements = useAdminGetAdPlacements();
  const campaign = data?.data;

  if (isLoading) return <div className="h-96 animate-pulse rounded-3xl bg-muted" aria-busy="true" />;
  if (!campaign) return <AdminError error={error} onRetry={() => refetch()} />;

  const placement = placements.data?.data.find((p) => p.id === campaign.placementId);
  const isBanner = campaign.placement.key === PLACEMENT_HOMEPAGE;
  const sub = campaign.subscription;

  return (
    <div className="space-y-6">
      <Link href="/admin/ads" className="group inline-flex items-center text-sm text-muted-foreground transition-colors hover:text-foreground">
        <ChevronLeft className="mr-1 h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
        {a.backToQueue}
      </Link>

      <div>
        <div className="flex flex-wrap items-center gap-3">
          <CampaignStatusBadge status={campaign.status} />
          <DeliveryLabel campaign={campaign} />
          {campaign.status === AdCampaignStatus.PENDING_REVIEW && campaign.submittedAt && (
            <span className="text-xs text-muted-foreground">{fmt(a.waiting, { time: relative(campaign.submittedAt) })}</span>
          )}
          {campaign.pauseSource && (
            <span className="text-xs text-muted-foreground">{fmt(a.pausedBy, { source: a.pauseSources[campaign.pauseSource] })}</span>
          )}
        </div>
        <h2 className="mt-3 font-display text-4xl leading-tight">{campaign.headline}</h2>
      </div>

      <Panel title={a.creative}>
        <p className="mb-3 font-mono text-xs text-muted-foreground">
          {placement?.recommendedWidth && placement.recommendedHeight
            ? fmt(a.realSize, { name: campaign.placement.name, width: placement.recommendedWidth, height: placement.recommendedHeight })
            : campaign.placement.name}
        </p>
        <div className="overflow-x-auto pb-2">
          <div style={{ width: isBanner ? placement?.recommendedWidth ?? 1200 : 300 }}>
            <AdCreative
              placementKey={campaign.placement.key}
              layout="desktop"
              ratio={placement ? { width: placement.recommendedWidth, height: placement.recommendedHeight } : null}
              ad={{ ...campaign, displayDomain: domainOf(campaign.destinationUrl) ?? "" }}
            />
          </div>
        </div>
        <div className="mt-4 space-y-1 text-sm">
          <p className="text-xs text-muted-foreground">{a.destination}</p>
          <p className="break-all font-mono text-xs">{campaign.destinationUrl}</p>
          <a href={campaign.destinationUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-xs underline-offset-4 hover:underline">
            {a.openInNewTab} <ExternalLink className="h-3 w-3" />
          </a>
        </div>
        {campaign.adminNotes && (
          <div className="mt-4 rounded-xl bg-muted/60 p-3 text-sm">
            <p className="text-xs font-medium text-muted-foreground">{a.internalNote}</p>
            <p className="mt-1 whitespace-pre-wrap">{campaign.adminNotes}</p>
          </div>
        )}
        {campaign.rejectionReason && (
          <div className="mt-4 rounded-xl border border-red-500/25 bg-red-500/[0.06] p-3 text-sm">
            <p className="text-xs font-medium text-red-800">{a.rejectionReason}</p>
            <p className="mt-1 whitespace-pre-wrap">{campaign.rejectionReason}</p>
          </div>
        )}
      </Panel>

      <ActionsPanel campaign={campaign} />

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title={a.advertiser}>
          <Facts
            items={[
              [a.username, campaign.advertiser.username ? `@${campaign.advertiser.username}` : "—"],
              [a.name, campaign.advertiser.name ?? "—"],
              [a.email, campaign.advertiser.email ?? "—"],
              [a.company, campaign.advertiser.companyName ?? "—"],
            ]}
          />
        </Panel>
        <Panel title={d.schedule}>
          <Facts
            items={[
              [d.plan, `${campaign.plan.name} · ${billingLabel(campaign)}`],
              [d.total, formatAmount(campaign.totalAmount, campaign.currency, intl)],
              [d.paidPeriods, campaign.purchasedPeriods > 0 ? formatDuration(t.ads.units, campaign.durationUnit, campaign.durationCount * campaign.purchasedPeriods) : "—"],
              [d.requestedStart, formatAdDate(campaign.requestedStartAt, intl)],
              [d.startsAt, formatAdDate(campaign.startsAt, intl, true)],
              [d.endsAt, formatAdDate(campaign.endsAt, intl, true)],
              [a.submitted, formatAdDate(campaign.submittedAt, intl, true)],
              [a.reviewed, campaign.reviewedAt ? `${formatAdDate(campaign.reviewedAt, intl, true)}${campaign.reviewedBy?.username ? ` · @${campaign.reviewedBy.username}` : ""}` : "—"],
              [a.pausedTotal, campaign.pausedSecondsTotal > 0 ? duration(campaign.pausedSecondsTotal) : "—"],
            ]}
          />
        </Panel>
      </div>

      {sub && (
        <Panel title={d.subscription}>
          <Facts
            items={[
              [d.subscriptionStatus, t.ads.subscriptionStatus[sub.status]],
              [d.currentPeriodEnd, formatAdDate(sub.currentPeriodEnd, intl)],
              [d.renewal, sub.cancelAtPeriodEnd ? a.renewalOff : a.renewalOn],
              [a.collection, sub.isCollectionPaused ? d.billingPaused : a.collecting],
              [a.stripeSubscription, <StripeLink key="sub" kind="subscriptions" id={sub.stripeSubscriptionId} livemode={sub.livemode} />],
            ]}
          />
        </Panel>
      )}

      <Panel title={t.ads.payments.title}>
        {(campaign.payments ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">{t.ads.payments.empty}</p>
        ) : (
          <TableShell minWidth={760}>
            <thead>
              <tr>
                <th scope="col" className={th}>{t.ads.payments.date}</th>
                <th scope="col" className={th}>{t.ads.payments.status}</th>
                <th scope="col" className={cn(th, "text-right")}>{t.ads.payments.amount}</th>
                <th scope="col" className={cn(th, "text-right")}>{t.ads.payments.refunded}</th>
                <th scope="col" className={th}>{a.stripe}</th>
              </tr>
            </thead>
            <tbody>
              {campaign.payments!.map((payment) => (
                <tr key={payment.id}>
                  <td className={td}>
                    {formatAdDate(payment.paidAt ?? payment.createdAt, intl, true)}
                    <p className="text-xs text-muted-foreground">
                      {payment.billingReason === "CHECKOUT" ? t.ads.payments.reasonCheckout : t.ads.payments.reasonRenewal}
                      {!payment.livemode && ` · ${a.testMode}`}
                    </p>
                  </td>
                  <td className={td}>
                    <PaymentStatusBadge status={payment.status} />
                    {payment.failureReason && <p className="mt-1 text-xs text-muted-foreground">{payment.failureReason}</p>}
                  </td>
                  <td className={cn(td, "text-right font-mono tabular-nums")}>{formatAmount(payment.amount, payment.currency, intl)}</td>
                  <td className={cn(td, "text-right font-mono tabular-nums")}>
                    {(toCents(payment.amountRefunded) ?? 0) > 0 ? formatAmount(payment.amountRefunded, payment.currency, intl) : "—"}
                  </td>
                  <td className={cn(td, "space-y-0.5")}>
                    <div><StripeLink kind="payments" id={payment.stripePaymentIntentId} livemode={payment.livemode} /></div>
                    {payment.stripeInvoiceId && <div><StripeLink kind="invoices" id={payment.stripeInvoiceId} livemode={payment.livemode} /></div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </TableShell>
        )}
      </Panel>

      {hasStats(campaign) && (
        <Panel title={d.stats}>
          <AdminStats campaign={campaign} />
        </Panel>
      )}
    </div>
  );
}
