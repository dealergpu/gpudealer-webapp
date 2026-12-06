'use client';

import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { AdDeliveryState, type AdCampaign, type AdCampaignStatus } from "@/lib/api";
import { CAMPAIGN_STATUS_TONE, STATUS_TONE_CLASS, formatAdDate, type StatusTone } from "@/lib/ads";
import { cn } from "@/lib/utils";

export function ToneBadge({ tone, children, className }: { tone: StatusTone; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium", STATUS_TONE_CLASS[tone], className)}>
      {children}
    </span>
  );
}

export function CampaignStatusBadge({ status, className }: { status: AdCampaignStatus; className?: string }) {
  const { t } = useI18n();
  return (
    <ToneBadge tone={CAMPAIGN_STATUS_TONE[status]} className={className}>
      {t.ads.status[status]}
    </ToneBadge>
  );
}

/** "Live now", "Starts Dec 6", "Ended Dec 20", "Paused" — nothing for NOT_SERVING. */
export function DeliveryLabel({ campaign, className }: { campaign: Pick<AdCampaign, "deliveryState" | "startsAt" | "endsAt">; className?: string }) {
  const { t, intl } = useI18n();
  const d = t.ads.delivery;
  let label: string | null = null;
  switch (campaign.deliveryState) {
    case AdDeliveryState.SERVING:
      label = d.SERVING;
      break;
    case AdDeliveryState.SCHEDULED:
      label = fmt(d.SCHEDULED, { date: formatAdDate(campaign.startsAt, intl) });
      break;
    case AdDeliveryState.ENDED:
      label = fmt(d.ENDED, { date: formatAdDate(campaign.endsAt, intl) });
      break;
    case AdDeliveryState.PAUSED:
      label = d.PAUSED;
      break;
  }
  if (!label) return null;
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs text-muted-foreground", className)}>
      {campaign.deliveryState === AdDeliveryState.SERVING && (
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden />
      )}
      {label}
    </span>
  );
}

/** "One-time × 3", "Weekly", "Monthly". */
export function useBillingLabel() {
  const { t } = useI18n();
  return (campaign: Pick<AdCampaign, "billingType" | "durationUnit" | "periods">) =>
    campaign.billingType === "SUBSCRIPTION"
      ? t.ads.billing.subscription[campaign.durationUnit]
      : fmt(t.ads.billing.oneTime, { count: campaign.periods });
}
