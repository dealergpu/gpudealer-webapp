'use client';

import { Link, usePathname } from "@/i18n/navigation";
import { useI18n } from "@/i18n/client";
import { stripeDashboardUrl } from "@/lib/ads";
import { Button } from "@/components/ui/button";
import { apiStatus } from "@/components/ads/use-ad-error";
import { cn } from "@/lib/utils";

export function AdminNav() {
  const { t } = useI18n();
  const a = t.adminAds.nav;
  const pathname = usePathname();
  const links = [
    { href: "/admin", label: a.overview, exact: true },
    { href: "/admin/ads", label: a.review, exact: false },
    { href: "/admin/ads/reports", label: a.reports, exact: true },
    { href: "/admin/ads/payments", label: a.payments, exact: true },
    { href: "/admin/ads/subscriptions", label: a.subscriptions, exact: true },
    { href: "/admin/ads/pricing", label: a.pricing, exact: true },
  ];
  const section = ["/admin/ads/reports", "/admin/ads/payments", "/admin/ads/subscriptions", "/admin/ads/pricing"];
  const isActive = (href: string, exact: boolean) =>
    exact ? pathname === href : pathname.startsWith(href) && !section.some((s) => pathname.startsWith(s));

  return (
    <nav aria-label={t.adminAds.navLabel} className="flex flex-wrap gap-2">
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          aria-current={isActive(link.href, link.exact) ? "page" : undefined}
          className={cn(
            "rounded-full border px-3.5 py-1.5 text-sm transition-colors",
            isActive(link.href, link.exact) ? "border-foreground bg-foreground text-background" : "border-white/15 text-muted-foreground hover:text-foreground",
          )}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}

/** Admin load error: a 403 means the account lacks the API's ADMIN role. */
export function AdminError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useI18n();
  const forbidden = apiStatus(error) === 403;
  return (
    <div role="alert" className="rounded-3xl border border-border bg-card px-6 py-12 text-center">
      <p className="font-display text-2xl">{forbidden ? t.adminAds.noApiAccess : t.adminAds.loadFailed}</p>
      {!forbidden && onRetry && (
        <Button variant="outline" className="mt-5" onClick={onRetry}>{t.common.tryAgain}</Button>
      )}
    </div>
  );
}

export function AdminTitle({ title, description, children }: { title: string; description?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h2 className="font-display text-4xl leading-none">{title}</h2>
        {description && <p className="mt-2 text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </div>
  );
}

export function NativeSelect({
  label,
  value,
  onChange,
  options,
  id,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  id: string;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-xs font-medium">{label}</label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="flex h-9 w-full min-w-40 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </div>
  );
}

export function Pager({ page, totalPages, onChange, disabled }: { page: number; totalPages: number; onChange: (page: number) => void; disabled?: boolean }) {
  const { t } = useI18n();
  if (totalPages <= 1) return null;
  return (
    <nav aria-label={t.search.pagination} className="mt-6 flex items-center justify-center gap-3">
      <Button variant="outline" size="sm" onClick={() => onChange(page - 1)} disabled={page <= 1 || disabled}>{t.common.previous}</Button>
      <span className="px-2 font-mono text-xs text-muted-foreground">{page} / {totalPages}</span>
      <Button variant="outline" size="sm" onClick={() => onChange(page + 1)} disabled={page >= totalPages || disabled}>{t.common.next}</Button>
    </nav>
  );
}

export function TableShell({ children, minWidth = 720 }: { children: React.ReactNode; minWidth?: number }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-card">
      <table className="w-full text-sm" style={{ minWidth }}>{children}</table>
    </div>
  );
}

export const th = "px-4 py-2.5 text-left text-xs font-medium text-muted-foreground";
export const td = "border-t border-border px-4 py-2.5 align-top";

/** A Stripe id, linked to the Stripe dashboard (test mode when not live). */
export function StripeLink({ kind, id, livemode }: { kind: "payments" | "invoices" | "subscriptions"; id: string | null | undefined; livemode: boolean }) {
  if (!id) return <span className="text-muted-foreground">—</span>;
  return (
    <a
      href={stripeDashboardUrl(kind, id, livemode)}
      target="_blank"
      rel="noopener noreferrer"
      className="font-mono text-xs underline-offset-4 hover:underline"
    >
      {id}
    </a>
  );
}

export function TableSkeleton() {
  return <div className="h-64 animate-pulse rounded-2xl bg-muted" aria-busy="true" />;
}
