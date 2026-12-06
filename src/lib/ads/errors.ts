import { ApiError } from "@/lib/api";

export type AdApiError = {
  status: number | null;
  code: string | null;
  message: string | null;
  /** Per-field messages from a 400, keyed by request field. */
  fields: Record<string, string>;
};

function fieldMessage(value: unknown): string {
  if (Array.isArray(value)) return value.map(String).join(" ");
  return typeof value === "string" ? value : String(value);
}

/** Reads the API's `{ error: { code, message, fields } }` out of any thrown error. */
export function adApiError(error: unknown): AdApiError {
  if (!(error instanceof ApiError)) return { status: null, code: null, message: null, fields: {} };
  const body = (error.data as { error?: { code?: string; message?: string; fields?: Record<string, unknown> } } | null)?.error;
  const fields: Record<string, string> = {};
  for (const [key, value] of Object.entries(body?.fields ?? {})) fields[key] = fieldMessage(value);
  return { status: error.status, code: body?.code ?? null, message: body?.message ?? null, fields };
}

export function errorStatus(error: unknown): number | null {
  return error instanceof ApiError ? error.status : null;
}
