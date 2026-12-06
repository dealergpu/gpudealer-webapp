'use client';

import { useId, useState } from "react";
import type { AdStatsDailyRow } from "@/lib/api";

const W = 600;
const H = 140;
const PAD_TOP = 10;
const PAD_BOTTOM = 4;

/**
 * One series over time — a 2px line with a soft fill, a hover crosshair and
 * tooltip, and an sr-only table. Impressions and clicks get one chart each
 * (never two y-scales on one chart). Plain SVG: no chart library in the
 * Worker bundle.
 */
function SeriesChart({
  title,
  rows,
  pick,
  intl,
}: {
  title: string;
  rows: AdStatsDailyRow[];
  pick: (row: AdStatsDailyRow) => number;
  intl: string;
}) {
  const gradientId = useId();
  const [hover, setHover] = useState<number | null>(null);
  const values = rows.map(pick);
  const max = Math.max(1, ...values);
  const step = rows.length > 1 ? W / (rows.length - 1) : 0;
  const x = (i: number) => (rows.length > 1 ? i * step : W / 2);
  const y = (v: number) => PAD_TOP + (1 - v / max) * (H - PAD_TOP - PAD_BOTTOM);
  const line = values.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `${line} L${x(values.length - 1).toFixed(1)},${H} L${x(0).toFixed(1)},${H} Z`;
  const number = new Intl.NumberFormat(intl);
  const day = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString(intl, { month: "short", day: "numeric", timeZone: "UTC" });
  const total = values.reduce((sum, v) => sum + v, 0);

  const onMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - rect.left) / rect.width;
    setHover(rows.length > 1 ? Math.round(ratio * (rows.length - 1)) : 0);
  };

  return (
    <figure className="min-w-0">
      <figcaption className="mb-2 flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium">{title}</span>
        <span className="font-mono text-xs text-muted-foreground tabular-nums">{number.format(total)}</span>
      </figcaption>
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="h-36 w-full touch-none overflow-visible text-accent"
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
          aria-hidden
        >
          <defs>
            <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.18" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          {/* Recessive baseline + midline */}
          <line x1="0" x2={W} y1={H} y2={H} className="stroke-border" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          <line x1="0" x2={W} y1={y(max / 2)} y2={y(max / 2)} className="stroke-border" strokeDasharray="3 4" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          {rows.length > 0 && <path d={area} fill={`url(#${gradientId})`} />}
          {rows.length > 0 && (
            <path d={line} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          )}
          {hover != null && rows[hover] && (
            <line x1={x(hover)} x2={x(hover)} y1="0" y2={H} className="stroke-foreground/30" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          )}
        </svg>
        {hover != null && rows[hover] && (
          <div
            className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 -translate-y-full rounded-lg border border-border bg-popover px-2.5 py-1.5 text-xs shadow-md"
            style={{ left: `${(x(hover) / W) * 100}%` }}
          >
            <span className="text-muted-foreground">{day(rows[hover].date)}</span>{" "}
            <span className="font-mono font-medium tabular-nums">{number.format(values[hover])}</span>
          </div>
        )}
        <span className="absolute right-0 top-0 font-mono text-[10px] text-muted-foreground tabular-nums">{number.format(max)}</span>
      </div>
      {rows.length > 0 && (
        <div className="mt-1 flex justify-between font-mono text-[10px] text-muted-foreground">
          <span>{day(rows[0].date)}</span>
          <span>{day(rows[rows.length - 1].date)}</span>
        </div>
      )}
      <table className="sr-only">
        <caption>{title}</caption>
        <tbody>
          {rows.map((row, i) => (
            <tr key={row.date}>
              <th scope="row">{row.date}</th>
              <td>{values[i]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

export function DailyChart({
  rows,
  intl,
  labels,
}: {
  rows: AdStatsDailyRow[];
  intl: string;
  labels: { impressions: string; clicks: string };
}) {
  return (
    <div className="grid gap-8 md:grid-cols-2">
      <SeriesChart title={labels.impressions} rows={rows} pick={(r) => r.impressions} intl={intl} />
      <SeriesChart title={labels.clicks} rows={rows} pick={(r) => r.clicks} intl={intl} />
    </div>
  );
}
