'use client';

import { ArrowRight, BarChart3, ClipboardCheck, CreditCard, Tags } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { AdCampaignStatus, useAdminGetAdCampaigns } from "@/lib/api";
import { AdminError } from "@/components/admin/AdminShared";
import { apiStatus } from "@/components/ads/use-ad-error";

export function AdminHomeClient() {
  const { t } = useI18n();
  const h = t.adminAds.home;
  const pending = useAdminGetAdCampaigns({ status: AdCampaignStatus.PENDING_REVIEW, limit: 1 });
  const count = pending.data?.pagination.total;

  if (apiStatus(pending.error) === 403) return <AdminError error={pending.error} />;

  const cards = [
    {
      href: "/admin/ads",
      icon: ClipboardCheck,
      title: count == null ? h.review : fmt(h.reviewCount, { count }),
      body: h.reviewBody,
      highlight: (count ?? 0) > 0,
    },
    { href: "/admin/ads/reports", icon: BarChart3, title: h.reports, body: h.reportsBody },
    { href: "/admin/ads/payments", icon: CreditCard, title: h.payments, body: h.paymentsBody },
    { href: "/admin/ads/pricing", icon: Tags, title: h.pricing, body: h.pricingBody },
  ];

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map((card) => (
        <Link
          key={card.href}
          href={card.href}
          className="group flex min-h-48 flex-col rounded-3xl border border-border bg-card p-6 transition-colors hover:border-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <card.icon className={card.highlight ? "h-6 w-6 text-accent" : "h-6 w-6 text-muted-foreground"} strokeWidth={1.5} />
          <div className="mt-auto">
            <p className="font-display text-2xl leading-tight">{card.title}</p>
            <p className="mt-1 text-sm text-muted-foreground">{card.body}</p>
            <ArrowRight className="mt-3 h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </div>
        </Link>
      ))}
    </div>
  );
}
