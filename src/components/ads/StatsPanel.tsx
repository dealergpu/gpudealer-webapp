'use client';

import { useMemo, useState } from "react";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import type { AdCampaignStats, AdStatsBreakdownRow, AdStatsDailyRow, AdStatsTotals } from "@/lib/api";
import { AD_LIMITS, addDays, daysBetween, fillDailyGaps, formatAmount, formatCtr, isoDay } from "@/lib/ads";
import { DailyChart } from "@/components/ads/DailyChart";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** Date range state for stats/report queries: last 30 days by default, max 366. */
export function useStatsRange(defaultDays = 30) {
  const [from, setFrom] = useState(() => isoDay(addDays(new Date(), -(defaultDays - 1))));
  const [to, setTo] = useState(() => isoDay(new Date()));
  const span = from && to ? daysBetween(from, to) : NaN;
  const invalid = !Number.isFinite(span) || span < 0 ? "order" : span + 1 > AD_LIMITS.maxStatsDays ? "tooLong" : null;
  const params = invalid ? null : { from: `${from}T00:00:00.000Z`, to: `${to}T23:59:59.999Z` };
  return { from, to, setFrom, setTo, invalid, params } as const;
}

export type StatsRange = ReturnType<typeof useStatsRange>;

export function RangePicker({ range, children }: { range: StatsRange; children?: React.ReactNode }) {
  const { t } = useI18n();
  const s = t.ads.stats;
  const today = isoDay(new Date());
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="space-y-1.5">
        <Label htmlFor="stats-from" className="text-xs">{s.from}</Label>
        <Input id="stats-from" type="date" value={range.from} max={range.to || today} onChange={(e) => range.setFrom(e.target.value)} className="h-9 w-40" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="stats-to" className="text-xs">{s.to}</Label>
        <Input id="stats-to" type="date" value={range.to} min={range.from} max={today} onChange={(e) => range.setTo(e.target.value)} className="h-9 w-40" />
      </div>
      {[7, 30, 90].map((days) => (
        <Button
          key={days}
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => {
            range.setFrom(isoDay(addDays(new Date(), -(days - 1))));
            range.setTo(today);
          }}
        >
          {fmt(s.lastDays, { count: days })}
        </Button>
      ))}
      {children}
      {range.invalid && (
        <p role="alert" className="w-full text-sm text-destructive">
          {range.invalid === "order" ? s.rangeOrder : fmt(s.rangeTooLong, { days: AD_LIMITS.maxStatsDays })}
        </p>
      )}
    </div>
  );
}

export function KpiTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="bg-card p-5">
      <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">{label}</p>
      <p className="mt-2 font-display text-4xl leading-none tabular-nums">{value}</p>
      {hint && <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function KpiGrid({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border lg:grid-cols-4", className)}>
      {children}
    </div>
  );
}

export function TotalsTiles({ totals }: { totals: AdStatsTotals }) {
  const { t, intl } = useI18n();
  const s = t.ads.stats;
  const n = new Intl.NumberFormat(intl);
  // Uniques may be disabled on the API: 0 uniques with impressions means "unknown".
  const uniques = totals.uniqueImpressions === 0 && totals.impressions > 0 ? "—" : n.format(totals.uniqueImpressions);
  return (
    <KpiGrid>
      <KpiTile label={s.impressions} value={n.format(totals.impressions)} />
      <KpiTile label={s.clicks} value={n.format(totals.clicks)} />
      <KpiTile label={s.ctr} value={formatCtr(totals.ctr, intl)} />
      <KpiTile label={s.uniqueVisitors} value={uniques} />
    </KpiGrid>
  );
}

/** Label for a breakdown row key: country codes → names, device enums → words. */
export function useBreakdownLabel() {
  const { t, intl } = useI18n();
  const regions = useMemo(() => {
    try {
      return new Intl.DisplayNames([intl], { type: "region" });
    } catch {
      return null;
    }
  }, [intl]);
  return (kind: "country" | "device" | "plain", key: string | null) => {
    if (key == null) return t.ads.stats.unknown;
    if (kind === "country" && /^[A-Z]{2}$/.test(key)) return regions?.of(key) ?? key;
    if (kind === "device") return t.ads.stats.devices[key as keyof typeof t.ads.stats.devices] ?? key;
    return key;
  };
}

export function BreakdownTable({
  title,
  rows,
  kind = "plain",
  firstColumn,
}: {
  title: string;
  rows: AdStatsBreakdownRow[];
  kind?: "country" | "device" | "plain";
  firstColumn?: string;
}) {
  const { t, intl } = useI18n();
  const s = t.ads.stats;
  const label = useBreakdownLabel();
  const n = new Intl.NumberFormat(intl);
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card">
      <h3 className="border-b border-border px-4 py-3 text-sm font-semibold">{title}</h3>
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted-foreground">{s.noData}</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th scope="col" className="px-4 py-2 font-medium">{firstColumn ?? title}</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">{s.impressionsShort}</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">{s.clicks}</th>
              <th scope="col" className="px-4 py-2 text-right font-medium">{s.ctr}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={`${row.key}-${i}`} className="border-t border-border">
                <td className="max-w-[12rem] truncate px-4 py-2">{label(kind, row.key)}</td>
                <td className="px-2 py-2 text-right font-mono tabular-nums">{n.format(row.impressions)}</td>
                <td className="px-2 py-2 text-right font-mono tabular-nums">{n.format(row.clicks)}</td>
                <td className="px-4 py-2 text-right font-mono tabular-nums">{formatCtr(row.ctr, intl)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function DailySection({ daily, from, to }: { daily: AdStatsDailyRow[]; from: string; to: string }) {
  const { t, intl } = useI18n();
  const rows = useMemo(() => fillDailyGaps(daily, from, to), [daily, from, to]);
  return (
    <div className="rounded-2xl border border-border bg-card p-5">
      <DailyChart rows={rows} intl={intl} labels={{ impressions: t.ads.stats.impressions, clicks: t.ads.stats.clicks }} />
    </div>
  );
}

export function StatsSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true">
      <div className="h-28 animate-pulse rounded-2xl bg-muted" />
      <div className="h-56 animate-pulse rounded-2xl bg-muted" />
    </div>
  );
}

/** Campaign stats: range picker, KPIs, daily charts, breakdowns and lifetime spend. */
export function StatsPanel({
  range,
  data,
  isLoading,
  isError,
  onRetry,
  currency,
}: {
  range: StatsRange;
  data: AdCampaignStats | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  currency: string;
}) {
  const { t, intl } = useI18n();
  const s = t.ads.stats;
  const n = new Intl.NumberFormat(intl);

  return (
    <div className="space-y-5">
      <RangePicker range={range} />
      {range.invalid ? null : isLoading ? (
        <StatsSkeleton />
      ) : isError || !data ? (
        <div className="rounded-2xl border border-border bg-card p-6 text-center">
          <p className="text-sm text-muted-foreground">{s.loadFailed}</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>{t.common.tryAgain}</Button>
        </div>
      ) : (
        <>
          <TotalsTiles totals={data.totals} />
          <DailySection daily={data.daily} from={data.range.from} to={data.range.to} />
          <div className="grid gap-4 lg:grid-cols-3">
            <BreakdownTable title={s.countries} rows={data.byCountry} kind="country" />
            <BreakdownTable title={s.devicesTitle} rows={data.byDevice} kind="device" />
            <BreakdownTable title={s.pages} rows={data.bySourcePage} />
          </div>
          <div>
            <h3 className="mb-3 text-sm font-semibold">{s.lifetime}</h3>
            <KpiGrid>
              <KpiTile label={s.spend} value={formatAmount(data.lifetime.spend, currency, intl)} />
              <KpiTile label={s.effectiveCpm} value={formatAmount(data.lifetime.effectiveCpm, currency, intl)} />
              <KpiTile label={s.effectiveCpc} value={formatAmount(data.lifetime.effectiveCpc, currency, intl)} />
              <KpiTile
                label={s.lifetimeTotals}
                value={n.format(data.lifetime.impressions)}
                hint={fmt(s.lifetimeHint, { clicks: n.format(data.lifetime.clicks), ctr: formatCtr(data.lifetime.ctr, intl) })}
              />
            </KpiGrid>
          </div>
        </>
      )}
    </div>
  );
}
