'use client';

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, ChevronLeft, CreditCard, ExternalLink, Loader2, Pause, Pencil, Play, XCircle } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import {
  AdCampaignStatus,
  AdPaymentStatus,
  cancelAdCampaign,
  createAdBillingPortal,
  createAdCheckout,
  getGetMyAdCampaignQueryKey,
  getGetMyAdCampaignsQueryKey,
  getGetMyAdPaymentsQueryKey,
  pauseAdCampaign,
  resumeAdCampaign,
  updateAdCampaignSubscription,
  useGetMyAdCampaign,
  useGetMyAdCampaignStats,
  useGetMyAdPayments,
  type AdCampaign,
  type AdCampaignResponse,
  type AdPayment,
} from "@/lib/api";
import {
  PLACEMENT_HOMEPAGE,
  campaignActions,
  campaignReturnUrls,
  domainOf,
  elapsedFraction,
  formatAdDate,
  formatAmount,
  formatDuration,
  hasStats,
  isUnpaid,
  splitSeconds,
  toCents,
} from "@/lib/ads";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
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
import { CampaignStatusBadge, DeliveryLabel, ToneBadge, useBillingLabel } from "@/components/ads/CampaignStatus";
import { CampaignMessage } from "@/components/ads/EditCampaignClient";
import { StatsPanel, useStatsRange } from "@/components/ads/StatsPanel";
import { apiStatus, useAdErrorHandler } from "@/components/ads/use-ad-error";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const POLL_MS = 2000;
const POLL_TIMEOUT_MS = 30_000;

type CheckoutPhase = "confirming" | "paid" | "timeout" | "cancelled" | null;

export function Panel({ title, children, className, action }: { title: string; children: React.ReactNode; className?: string; action?: React.ReactNode }) {
  return (
    <section className={cn("rounded-3xl border border-border bg-card p-6 md:p-8", className)}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-3xl leading-none">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Facts({ items }: { items: [label: string, value: React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="mt-0.5 font-medium tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Notice({ tone, icon: Icon, children }: { tone: "info" | "success" | "warning" | "error"; icon: typeof AlertCircle; children: React.ReactNode }) {
  const classes = {
    info: "border-sky-500/25 bg-sky-500/10 text-sky-800",
    success: "border-emerald-600/20 bg-emerald-600/10 text-emerald-800",
    warning: "border-amber-500/25 bg-amber-500/10 text-amber-800",
    error: "border-red-500/25 bg-red-500/10 text-red-800",
  }[tone];
  return (
    <div role="status" className={cn("flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm", classes)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

/** "2 days 4 h" / "3 h 20 min". */
export function useDurationLabel() {
  const { t } = useI18n();
  return (seconds: number) => {
    const { days, hours, minutes } = splitSeconds(seconds);
    return days > 0 ? fmt(t.ads.detail.durationDays, { days, hours }) : fmt(t.ads.detail.durationHours, { hours, minutes });
  };
}

const PAYMENT_TONE: Record<AdPaymentStatus, "neutral" | "amber" | "green" | "red"> = {
  PENDING: "amber",
  SUCCEEDED: "green",
  FAILED: "red",
  EXPIRED: "neutral",
  REFUNDED: "neutral",
  PARTIALLY_REFUNDED: "amber",
};

export function PaymentStatusBadge({ status }: { status: AdPaymentStatus }) {
  const { t } = useI18n();
  return <ToneBadge tone={PAYMENT_TONE[status]}>{t.ads.paymentStatus[status]}</ToneBadge>;
}

function PaymentsPanel({ campaignId }: { campaignId: string }) {
  const { t, intl } = useI18n();
  const p = t.ads.payments;
  const [showIncomplete, setShowIncomplete] = useState(false);
  const { data, isLoading, isError, refetch } = useGetMyAdPayments({ campaignId, limit: 50 });
  const all = data?.data ?? [];
  const incomplete = (payment: AdPayment) => payment.status === AdPaymentStatus.PENDING || payment.status === AdPaymentStatus.EXPIRED;
  const rows = showIncomplete ? all : all.filter((payment) => !incomplete(payment));
  const hiddenCount = all.length - rows.length;

  return (
    <Panel
      title={p.title}
      action={
        (hiddenCount > 0 || showIncomplete) && (
          <div className="flex items-center gap-2">
            <Switch id="show-incomplete" checked={showIncomplete} onCheckedChange={setShowIncomplete} />
            <Label htmlFor="show-incomplete" className="text-xs">{p.showIncomplete}</Label>
          </div>
        )
      }
    >
      {isLoading ? (
        <div className="h-20 animate-pulse rounded-xl bg-muted" />
      ) : isError ? (
        <div className="text-sm text-muted-foreground">
          {p.loadFailed}{" "}
          <Button variant="link" className="h-auto p-0" onClick={() => refetch()}>{t.common.tryAgain}</Button>
        </div>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{p.empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th scope="col" className="py-2 pr-4 font-medium">{p.date}</th>
                <th scope="col" className="py-2 pr-4 font-medium">{p.reason}</th>
                <th scope="col" className="py-2 pr-4 font-medium">{p.status}</th>
                <th scope="col" className="py-2 pr-4 text-right font-medium">{p.amount}</th>
                <th scope="col" className="py-2 text-right font-medium">{p.refunded}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((payment) => (
                <tr key={payment.id} className="border-t border-border">
                  <td className="py-2.5 pr-4">{formatAdDate(payment.paidAt ?? payment.createdAt, intl)}</td>
                  <td className="py-2.5 pr-4 text-muted-foreground">
                    {payment.billingReason === "CHECKOUT" ? p.reasonCheckout : p.reasonRenewal}
                  </td>
                  <td className="py-2.5 pr-4"><PaymentStatusBadge status={payment.status} /></td>
                  <td className="py-2.5 pr-4 text-right font-mono tabular-nums">{formatAmount(payment.amount, payment.currency, intl)}</td>
                  <td className="py-2.5 text-right font-mono tabular-nums text-muted-foreground">
                    {(toCents(payment.amountRefunded) ?? 0) > 0 ? formatAmount(payment.amountRefunded, payment.currency, intl) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function CampaignStats({ campaign }: { campaign: AdCampaign }) {
  const range = useStatsRange();
  const { data, isLoading, isError, refetch } = useGetMyAdCampaignStats(campaign.id, range.params ?? undefined, {
    query: { enabled: range.params != null },
  });
  return (
    <StatsPanel range={range} data={data?.data} isLoading={isLoading} isError={isError} onRetry={() => refetch()} currency={campaign.currency} />
  );
}

export function CampaignDetailClient({ id, checkout }: { id: string; checkout: "success" | "cancelled" | null }) {
  const { t, locale, intl } = useI18n();
  const d = t.ads.detail;
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const handleError = useAdErrorHandler();
  const billingLabel = useBillingLabel();
  const duration = useDurationLabel();

  const [phase, setPhase] = useState<CheckoutPhase>(checkout === "success" ? "confirming" : checkout);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"pause" | "cancel" | null>(null);
  const [portalUnavailable, setPortalUnavailable] = useState(false);

  // After Stripe, poll until the webhook has moved the ad past payment. The
  // page never marks anything paid itself.
  const { data, isLoading, error, refetch } = useGetMyAdCampaign(id, {
    query: { refetchInterval: phase === "confirming" ? POLL_MS : false },
  });
  const campaign = data?.data;

  useEffect(() => {
    if (phase === "confirming" && campaign && !isUnpaid(campaign.status)) {
      setPhase("paid");
      void queryClient.invalidateQueries({ queryKey: getGetMyAdPaymentsQueryKey() });
      void queryClient.invalidateQueries({ queryKey: getGetMyAdCampaignsQueryKey() });
    }
  }, [phase, campaign, queryClient]);

  useEffect(() => {
    if (phase !== "confirming") return;
    const timer = setTimeout(() => setPhase((current) => (current === "confirming" ? "timeout" : current)), POLL_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  if (isLoading) {
    return (
      <>
        <PageHeader eyebrow={d.eyebrow} title={t.common.loading} />
        <div className="container mx-auto px-4 py-10 sm:px-6 lg:px-8">
          <div className="h-96 animate-pulse rounded-3xl bg-muted" aria-busy="true" />
        </div>
      </>
    );
  }

  if (!campaign) {
    return (
      <>
        <PageHeader eyebrow={d.eyebrow} title={apiStatus(error) === 404 ? d.notFound : d.loadFailed} />
        <div className="container mx-auto px-4 py-10 sm:px-6 lg:px-8">
          <CampaignMessage
            title={apiStatus(error) === 404 ? d.notFound : d.loadFailed}
            body={apiStatus(error) === 404 ? d.notFoundBody : undefined}
            action={
              apiStatus(error) === 404 ? (
                <Button asChild variant="outline"><Link href="/advertise/campaigns">{d.backToAds}</Link></Button>
              ) : (
                <Button variant="outline" onClick={() => refetch()}>{t.common.tryAgain}</Button>
              )
            }
          />
        </div>
      </>
    );
  }

  const actions = campaignActions(campaign);
  const elapsed = campaign.status === AdCampaignStatus.ACTIVE ? elapsedFraction(campaign.startsAt, campaign.endsAt) : null;
  const sub = campaign.subscription;

  const setCampaign = (next: AdCampaign) => {
    queryClient.setQueryData<AdCampaignResponse>(getGetMyAdCampaignQueryKey(id), { data: next });
    void queryClient.invalidateQueries({ queryKey: getGetMyAdCampaignsQueryKey() });
  };

  const perform = async (key: string, action: () => Promise<void>) => {
    setBusy(key);
    try {
      await action();
    } catch (err) {
      handleError(err);
      void refetch();
    } finally {
      setBusy(null);
    }
  };

  const pay = () =>
    perform("pay", async () => {
      const { successUrl, cancelUrl } = campaignReturnUrls(id, locale);
      const session = await createAdCheckout(id, { successUrl, cancelUrl });
      window.location.assign(session.data.checkoutUrl);
    });

  const cancel = () => perform("cancel", async () => setCampaign((await cancelAdCampaign(id)).data));
  const pause = () => perform("pause", async () => setCampaign((await pauseAdCampaign(id)).data));
  const resume = () => perform("resume", async () => setCampaign((await resumeAdCampaign(id)).data));
  const toggleRenew = (autoRenew: boolean) =>
    perform("renew", async () => {
      const updated = await updateAdCampaignSubscription(id, { cancelAtPeriodEnd: !autoRenew });
      setCampaign({ ...campaign, subscription: updated.data });
      toast({ title: autoRenew ? d.renewOnToast : d.renewOffToast });
    });

  const openPortal = async () => {
    setBusy("portal");
    try {
      const portal = await createAdBillingPortal({ returnUrl: campaignReturnUrls(id, locale).portalReturnUrl });
      window.location.assign(portal.data.url);
    } catch (err) {
      if (apiStatus(err) === 404) {
        setPortalUnavailable(true);
        toast({ title: d.noBillingAccount });
      } else {
        handleError(err);
      }
    } finally {
      setBusy(null);
    }
  };

  const spinner = (key: string) => busy === key && <Loader2 className="h-4 w-4 animate-spin" />;

  return (
    <>
      <PageHeader
        eyebrow={campaign.placement.name}
        title={campaign.headline}
        description={campaign.title}
      >
        <div className="flex flex-wrap items-center gap-3">
          <CampaignStatusBadge status={campaign.status} className="bg-background/60" />
          <DeliveryLabel campaign={campaign} />
        </div>
      </PageHeader>

      <div className="container mx-auto space-y-6 px-4 py-10 sm:px-6 lg:px-8">
        <Link href="/advertise/campaigns" className="group inline-flex items-center text-sm text-muted-foreground transition-colors hover:text-foreground">
          <ChevronLeft className="mr-1 h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
          {d.backToAds}
        </Link>

        {phase === "confirming" && (
          <Notice tone="info" icon={Loader2}>{d.checkoutConfirming}</Notice>
        )}
        {phase === "paid" && <Notice tone="success" icon={CheckCircle2}>{d.checkoutPaid}</Notice>}
        {phase === "timeout" && <Notice tone="warning" icon={AlertCircle}>{d.checkoutTimeout}</Notice>}
        {phase === "cancelled" && <Notice tone="warning" icon={XCircle}>{d.checkoutCancelled}</Notice>}

        {campaign.status === AdCampaignStatus.REJECTED && (
          <div className="rounded-2xl border border-red-500/25 bg-red-500/[0.06] p-5">
            <p className="flex items-center gap-2 font-semibold text-red-800">
              <AlertCircle className="h-4 w-4" />
              {d.rejectedTitle}
            </p>
            {campaign.rejectionReason && <p className="mt-2 whitespace-pre-wrap text-sm">{campaign.rejectionReason}</p>}
            <Button asChild size="sm" className="mt-4">
              <Link href={`/advertise/campaigns/${id}/edit`}>{d.editAndResubmit}</Link>
            </Button>
          </div>
        )}
        {actions.pausedByAdmin && <Notice tone="warning" icon={Pause}>{d.pausedByAdmin}</Notice>}
        {campaign.status === AdCampaignStatus.PENDING_REVIEW && <Notice tone="info" icon={AlertCircle}>{d.inReviewNote}</Notice>}

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <Panel title={d.creative}>
            <div className={cn(campaign.placement.key === PLACEMENT_HOMEPAGE ? "w-full" : "max-w-[300px]")}>
              <AdCreative
                placementKey={campaign.placement.key}
                ad={{ ...campaign, displayDomain: domainOf(campaign.destinationUrl) ?? "" }}
              />
            </div>
            <p className="mt-4 break-all text-xs text-muted-foreground">
              {d.destination}{" "}
              <a href={campaign.destinationUrl} target="_blank" rel="noopener noreferrer" className="text-foreground underline-offset-4 hover:underline">
                {campaign.destinationUrl}
              </a>
            </p>
          </Panel>

          {/* Actions — the API enforces every rule; this only hides what can't apply. */}
          <Panel title={d.actions}>
            <div className="flex flex-col gap-2">
              {actions.pay && (
                <Button variant="accent" onClick={pay} disabled={busy != null}>
                  {spinner("pay") || <CreditCard className="h-4 w-4" />}
                  {campaign.status === AdCampaignStatus.PENDING_PAYMENT ? d.continuePayment : d.payNow}
                </Button>
              )}
              {actions.edit && (
                <Button asChild variant="outline">
                  <Link href={`/advertise/campaigns/${id}/edit`}>
                    <Pencil className="h-4 w-4" />
                    {d.edit}
                  </Link>
                </Button>
              )}
              {actions.pause && (
                <Button variant="outline" onClick={() => setConfirm("pause")} disabled={busy != null}>
                  {spinner("pause") || <Pause className="h-4 w-4" />}
                  {d.pause}
                </Button>
              )}
              {actions.resume && (
                <Button onClick={resume} disabled={busy != null}>
                  {spinner("resume") || <Play className="h-4 w-4" />}
                  {d.resume}
                </Button>
              )}
              {actions.cancel && (
                <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setConfirm("cancel")} disabled={busy != null}>
                  {spinner("cancel") || <XCircle className="h-4 w-4" />}
                  {d.cancel}
                </Button>
              )}
              {!portalUnavailable && campaign.paidAt && (
                <Button variant="ghost" onClick={openPortal} disabled={busy != null}>
                  {spinner("portal") || <ExternalLink className="h-4 w-4" />}
                  {d.billingPortal}
                </Button>
              )}
              {campaign.status === AdCampaignStatus.CANCELLED && <p className="text-sm text-muted-foreground">{d.cancelledNote}</p>}
            </div>
          </Panel>
        </div>

        <Panel title={d.schedule}>
          <Facts
            items={[
              [d.plan, `${campaign.plan.name} · ${billingLabel(campaign)}`],
              [d.total, formatAmount(campaign.totalAmount, campaign.currency, intl)],
              [d.paidPeriods, campaign.purchasedPeriods > 0 ? formatDuration(t.ads.units, campaign.durationUnit, campaign.durationCount * campaign.purchasedPeriods) : "—"],
              [d.requestedStart, campaign.requestedStartAt ? formatAdDate(campaign.requestedStartAt, intl) : d.asSoonAsApproved],
              [d.startsAt, campaign.startsAt ? formatAdDate(campaign.startsAt, intl, true) : d.onApproval],
              [d.endsAt, formatAdDate(campaign.endsAt, intl, true)],
            ]}
          />
          {elapsed != null && (
            <div className="mt-6">
              <div className="mb-1.5 flex justify-between text-xs text-muted-foreground">
                <span>{d.elapsed}</span>
                <span className="tabular-nums">{Math.round(elapsed * 100)}%</span>
              </div>
              <Progress value={elapsed * 100} aria-label={d.elapsed} />
            </div>
          )}
          {campaign.pausedSecondsTotal > 0 && (
            <p className="mt-4 text-sm text-muted-foreground">{fmt(d.pausedCredited, { duration: duration(campaign.pausedSecondsTotal) })}</p>
          )}
        </Panel>

        {sub && (
          <Panel title={d.subscription}>
            <Facts
              items={[
                [d.subscriptionStatus, t.ads.subscriptionStatus[sub.status]],
                [d.currentPeriodEnd, formatAdDate(sub.currentPeriodEnd, intl)],
                [
                  d.renewal,
                  sub.cancelAtPeriodEnd
                    ? fmt(d.endsOnCancelled, { date: formatAdDate(sub.currentPeriodEnd, intl) })
                    : fmt(d.renewsOn, { date: formatAdDate(sub.currentPeriodEnd, intl) }),
                ],
              ]}
            />
            {sub.isCollectionPaused && <p className="mt-4 text-sm font-medium text-amber-700">{d.billingPaused}</p>}
            {actions.autoRenew && (
              <div className="mt-6 flex items-center gap-3">
                <Switch id="auto-renew" checked={!sub.cancelAtPeriodEnd} onCheckedChange={toggleRenew} disabled={busy != null} />
                <Label htmlFor="auto-renew">{d.autoRenew}</Label>
                {spinner("renew")}
              </div>
            )}
          </Panel>
        )}

        {hasStats(campaign) && (
          <Panel title={d.stats}>
            <CampaignStats campaign={campaign} />
          </Panel>
        )}

        <PaymentsPanel campaignId={id} />
      </div>

      <AlertDialog open={confirm != null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm === "pause" ? d.pauseConfirmTitle : d.cancelConfirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>{confirm === "pause" ? d.pauseConfirmBody : d.cancelConfirmBody}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{d.keep}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const action = confirm;
                setConfirm(null);
                if (action === "pause") void pause();
                if (action === "cancel") void cancel();
              }}
            >
              {confirm === "pause" ? d.pause : d.cancel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
