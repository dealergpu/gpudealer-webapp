'use client';

import { usePathname, useRouter } from "@/i18n/navigation";
import { useI18n } from "@/i18n/client";
import { ApiError, type ApiErrorResponse } from "@/lib/api";
import { signInPath } from "@/lib/auth-redirect";
import { useToast } from "@/hooks/use-toast";

export type FieldErrors = Record<string, string>;

/** `error.fields` values may be a message or a list of messages. */
export function fieldErrorsOf(error: unknown): FieldErrors | null {
  if (!(error instanceof ApiError) || error.status !== 400) return null;
  const fields = (error.data as ApiErrorResponse | null)?.error?.fields;
  if (!fields || Object.keys(fields).length === 0) return null;
  return Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [key, Array.isArray(value) ? value.map(String).join(" ") : String(value)]),
  );
}

export function apiErrorMessage(error: unknown): string | undefined {
  return error instanceof ApiError ? (error.data as ApiErrorResponse | null)?.error?.message : undefined;
}

export const apiStatus = (error: unknown): number | undefined => (error instanceof ApiError ? error.status : undefined);

/**
 * Shared handling for ads API errors: 401 → sign in and come back, 409 →
 * the API's message, 403 on admin calls → "no admin access on the API".
 * Field errors (400 with `fields`) are returned for the form to show inline.
 */
export function useAdErrorHandler({ admin = false }: { admin?: boolean } = {}) {
  const router = useRouter();
  const pathname = usePathname();
  const { toast } = useToast();
  const { t } = useI18n();

  return (error: unknown): FieldErrors | null => {
    const fields = fieldErrorsOf(error);
    if (fields) return fields;

    const message = apiErrorMessage(error);
    switch (apiStatus(error)) {
      case 401:
        toast({ title: t.report.sessionExpiredTitle, description: t.report.sessionExpiredBody });
        router.push(signInPath(pathname));
        break;
      case 403:
        toast({ title: t.ads.errors.notAllowed, description: admin ? t.adminAds.notAdminApi : message, variant: "destructive" });
        break;
      case 429:
        toast({ title: t.ads.errors.conflictTitle, description: t.ads.errors.rateLimited, variant: "destructive" });
        break;
      case 400:
      case 404:
      case 409:
        toast({ title: t.ads.errors.conflictTitle, description: message ?? t.common.genericError, variant: "destructive" });
        break;
      default:
        toast({ title: t.error.title, description: t.common.genericError, variant: "destructive" });
    }
    return null;
  };
}
