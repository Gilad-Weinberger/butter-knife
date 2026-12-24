import { CSRF_HEADER, CSRF_VALUE, ErrorBodySchema, IDEMPOTENCY_HEADER } from "@/shared/contracts/common";
import type { z } from "zod";

/**
 * The only way the browser talks to the backend: same-origin /api/v1 calls with
 * the CSRF header. Never to Supabase (CSP connect-src 'self' enforces it).
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

interface Options {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  /** Sent as it is, instead of `body`: a picture or a file. */
  raw?: Blob;
  headers?: Record<string, string>;
  idempotencyKey?: string;
  ifMatch?: string;
  signal?: AbortSignal;
}

export async function api<T>(path: string, schema: z.ZodType<T> | null, opts: Options = {}): Promise<T> {
  const headers: Record<string, string> = { accept: "application/json", [CSRF_HEADER]: CSRF_VALUE, ...opts.headers };
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  if (opts.raw) headers["content-type"] = opts.raw.type || "application/octet-stream";
  if (opts.idempotencyKey) headers[IDEMPOTENCY_HEADER] = opts.idempotencyKey;
  if (opts.ifMatch) headers["if-match"] = opts.ifMatch;

  const res = await fetch(path, {
    method: opts.method ?? "GET",
    headers,
    body: opts.raw ? opts.raw : opts.body === undefined ? undefined : JSON.stringify(opts.body),
    credentials: "same-origin",
    cache: "no-store",
    signal: opts.signal,
  });

  if (res.status === 401 && typeof window !== "undefined") {
    const next = window.location.pathname + window.location.search;
    // Full navigation on purpose: drops all client state of the expired session.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(`/login?next=${encodeURIComponent(next)}`);
  }
  if (res.status === 204) return undefined as T;

  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const parsed = ErrorBodySchema.safeParse(json);
    if (parsed.success) {
      const { code, message, details } = parsed.data.error;
      throw new ApiError(res.status, code, message, details, parsed.data.meta.requestId);
    }
    throw new ApiError(res.status, "internal", "Unexpected response");
  }
  const data = (json as { data: unknown }).data;
  if (schema && process.env.NODE_ENV !== "production") {
    const check = schema.safeParse(data);
    if (!check.success) console.warn(`[api] ${path} response does not match its contract`, check.error.issues);
  }
  return data as T;
}
