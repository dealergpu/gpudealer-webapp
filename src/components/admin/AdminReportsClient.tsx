'use client';

import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { useI18n } from "@/i18n/client";
import { useAdminGetAdPlacements, useAdminGetAdReport, type AdminAdRevenueRow } from "@/lib/api";
import { formatAmount, formatCtr } from "@/lib/ads";
import { BreakdownTable, DailySection, KpiGrid, KpiTile, RangePicker, StatsSkeleton, TotalsTiles, useStatsRange } from "@/components/ads/StatsPanel";
import { CampaignStatusBadge } from "@/components/ads/CampaignStatus";
import { AdminError, AdminTitle, NativeSelect, TableShell, td, th } from "@/components/admin/AdminShared";
import { cn } from "@/lib/utils";

function RevenueTable({ title, rows, withPlacement }: { title: string; rows: AdminAdRevenueRow[]; withPlacement?: boolean }) {
  const { t, intl } = useI18n();
  const r = t.adminAds.reports;
  return (
    <div>
      <h3 className="mb-3 text-sm font-semibold">{title}</h3>
      {rows.length === 0 ? (
        <p className="rounded-2xl border border-border bg-card px-4 py-6 text-sm text-muted-foreground">{t.ads.stats.noData}</p>
      ) : (
        <TableShell minWidth={520}>
          <thead>
            <tr>
              {withPlacement && <th scope="col" className={th}>{r.placement}</th>}
              <th scope="col" className={th}>{r.currency}</th>
              <th scope="col" className={cn(th, "text-right")}>{r.paymentsCount}</th>
              <th scope="col" className={cn(th, "text-right")}>{r.gross}</th>
              <th scope="col" className={cn(th, "text-right")}>{r.refunded}</th>
              <th scope="col" className={cn(th, "text-right")}>{r.net}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.placement ?? ""}-${row.currency}`}>
                {withPlacement && <td className={td}>{row.placement}</td>}
                <td className={td}>{row.currency}</td>
                <td className={cn(td, "text-right tabular-nums")}>{row.payments}</td>
                <td className={cn(td, "text-right font-mono tabular-nums")}>{formatAmount(row.gross, row.currency, intl)}</td>
                <td className={cn(td, "text-right font-mono tabular-nums")}>{formatAmount(row.refunded, row.currency, intl)}</td>
                <td className={cn(td, "text-right font-mono font-semibold tabular-nums")}>{formatAmount(row.net, row.currency, intl)}</td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      )}
    </div>
  );
}

export function AdminReportsClient() {
  const { t, intl } = useI18n();
  const r = t.adminAds.reports;
  const s = t.ads.stats;
  const range = useStatsRange();
  const [placement, setPlacement] = useState("");
  const placements = useAdminGetAdPlacements();
  const { data, isLoading, error, refetch } = useAdminGetAdReport(
    range.params ? { ...range.params, ...(placement ? { placement } : {}) } : undefined,
    { query: { enabled: range.params != null } },
  );
  const report = data?.data;
  const n = new Intl.NumberFormat(intl);

  return (
    <div className="space-y-6">
      <AdminTitle title={r.title} description={r.description} />
      <RangePicker range={range}>
        <div className="w-56">
          <NativeSelect
            id="report-placement"
            label={r.placement}
            value={placement}
            onChange={setPlacement}
            options={[{ value: "", label: t.common.all }, ...(placements.data?.data ?? []).map((p) => ({ value: p.key, label: p.name }))]}
          />
        </div>
      </RangePicker>

      {range.invalid ? null : isLoading ? (
        <StatsSkeleton />
      ) : error || !report ? (
        <AdminError error={error} onRetry={() => refetch()} />
      ) : (
        <>
          {report.totals ? <TotalsTiles totals={report.totals} /> : <p className="text-sm text-muted-foreground">{s.noData}</p>}
          {report.totals && report.totals.filteredBotEvents > 0 && (
            <p className="text-xs text-muted-foreground">{n.format(report.totals.filteredBotEvents)} {r.botsFiltered}</p>
          )}
          <DailySection daily={report.daily} from={report.range.from} to={report.range.to} />

          <div className="grid gap-6 lg:grid-cols-2">
            <RevenueTable title={r.revenue} rows={report.revenue} />
            <RevenueTable title={r.revenueByPlacement} rows={report.revenueByPlacement} withPlacement />
          </div>

          <div>
            <h3 className="mb-3 text-sm font-semibold">{r.byPlacement}</h3>
            <BreakdownTable
              title={r.byPlacement}
              firstColumn={r.placement}
              rows={report.byPlacement.map((row) => ({ key: row.placement, impressions: row.impressions, clicks: row.clicks, ctr: row.ctr }))}
            />
          </div>

          <div>
            <h3 className="mb-3 text-sm font-semibold">{r.topCampaigns}</h3>
            {report.byCampaign.length === 0 ? (
              <p className="rounded-2xl border border-border bg-card px-4 py-6 text-sm text-muted-foreground">{s.noData}</p>
            ) : (
              <TableShell minWidth={760}>
                <thead>
                  <tr>
                    <th scope="col" className={th}>{t.adminAds.campaigns.ad}</th>
                    <th scope="col" className={th}>{t.adminAds.campaigns.advertiser}</th>
                    <th scope="col" className={th}>{t.adminAds.campaigns.status}</th>
                    <th scope="col" className={cn(th, "text-right")}>{s.impressionsShort}</th>
                    <th scope="col" className={cn(th, "text-right")}>{s.clicks}</th>
                    <th scope="col" className={cn(th, "text-right")}>{s.ctr}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.byCampaign.map((row) => (
                    <tr key={row.campaignId}>
                      <td className={td}>
                        <Link href={`/admin/ads/${row.campaignId}`} className="font-medium underline-offset-4 hover:underline">{row.headline}</Link>
                        <p className="text-xs text-muted-foreground">{row.placement}</p>
                      </td>
                      <td className={td}>{row.advertiser ? `@${row.advertiser}` : "—"}</td>
                      <td className={td}><CampaignStatusBadge status={row.status} /></td>
                      <td className={cn(td, "text-right font-mono tabular-nums")}>{n.format(row.impressions)}</td>
                      <td className={cn(td, "text-right font-mono tabular-nums")}>{n.format(row.clicks)}</td>
                      <td className={cn(td, "text-right font-mono tabular-nums")}>{formatCtr(row.ctr, intl)}</td>
                    </tr>
                  ))}
                </tbody>
              </TableShell>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <BreakdownTable title={s.countries} rows={report.byCountry} kind="country" />
            <BreakdownTable title={s.devicesTitle} rows={report.byDevice} kind="device" />
            <BreakdownTable title={r.referrers} rows={report.byReferrer} />
          </div>

          <div>
            <h3 className="mb-3 text-sm font-semibold">{r.campaignsByStatus}</h3>
            <KpiGrid>
              {report.campaignsByStatus.map((row) => (
                <KpiTile key={row.status} label={t.ads.status[row.status]} value={n.format(row.count)} />
              ))}
            </KpiGrid>
          </div>
        </>
      )}
    </div>
  );
}
