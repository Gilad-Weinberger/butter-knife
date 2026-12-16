import "server-only";
import { FlagsSchema } from "@/shared/contracts/me";
import { adminDb, hasAdminKey } from "../db/admin";
import { logger } from "../observability/logger";

/**
 * app_config is service-only (no RLS policies). Values are cached per server
 * instance for 60 s: they change rarely and are read on many requests.
 */
const TTL_MS = 60_000;
const cache = new Map<string, { at: number; value: unknown }>();

export async function getConfig<T>(key: string, fallback: T): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as T;
  if (!hasAdminKey()) return fallback;
  const { data, error } = await adminDb().from("app_config").select("value").eq("key", key).maybeSingle();
  if (error) {
    logger.warn("config.read_failed", { key, code: error.code });
    return hit ? (hit.value as T) : fallback;
  }
  const value = (data?.value ?? fallback) as T;
  cache.set(key, { at: Date.now(), value });
  return value;
}

export async function getFlags(): Promise<Record<string, boolean>> {
  const parsed = FlagsSchema.safeParse(await getConfig("flags", {}));
  return parsed.success ? parsed.data : {};
}
