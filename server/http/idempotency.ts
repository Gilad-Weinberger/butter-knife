import "server-only";
import type { Json } from "../db/database.types";
import { adminDb } from "../db/admin";
import { logger } from "../observability/logger";
import { AppError } from "./errors";

const KEY_RE = /^[A-Za-z0-9_-]{8,100}$/;

export interface StoredResponse {
  status: number;
  body: unknown;
}

export function parseIdempotencyKey(raw: string | null): string | null {
  if (raw === null) return null;
  if (!KEY_RE.test(raw)) throw new AppError("invalid_request", "Invalid Idempotency-Key");
  return raw;
}

/** Returns the stored response for a repeated key, or null. A key reused on another route is a conflict. */
export async function findIdempotent(userId: string, key: string, route: string): Promise<StoredResponse | null> {
  const { data, error } = await adminDb()
    .from("idempotency_keys")
    .select("route, status_code, response")
    .eq("user_id", userId)
    .eq("key", key)
    .maybeSingle();
  if (error) {
    logger.warn("idempotency.lookup_failed", { code: error.code });
    return null;
  }
  if (!data) return null;
  if (data.route !== route) throw new AppError("conflict", "Idempotency-Key was used for another request");
  return { status: data.status_code, body: data.response };
}

export async function storeIdempotent(userId: string, key: string, route: string, res: StoredResponse): Promise<void> {
  const { error } = await adminDb()
    .from("idempotency_keys")
    .insert({ user_id: userId, key, route, status_code: res.status, response: (res.body ?? {}) as NonNullable<Json> });
  if (error && error.code !== "23505") logger.warn("idempotency.store_failed", { code: error.code });
}
