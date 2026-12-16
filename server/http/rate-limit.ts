import "server-only";
import { adminDb, hasAdminKey } from "../db/admin";
import { logger } from "../observability/logger";
import { AppError } from "./errors";

export interface RateLimitRule {
  /** Bucket name, e.g. "feeds.validate". */
  name: string;
  max: number;
  windowSeconds: number;
}

interface HitResult {
  allowed: boolean;
  remaining: number;
  retryAfter: number;
}

async function hit(key: string, rule: RateLimitRule): Promise<HitResult | null> {
  const { data, error } = await adminDb().rpc("rate_limit_hit", {
    p_key: key,
    p_window_seconds: rule.windowSeconds,
    p_max: rule.max,
  });
  if (error) {
    // Fail open: a rate-limiter outage must not take the API down. It is logged.
    logger.warn("rate_limit.unavailable", { code: error.code });
    return null;
  }
  return data as unknown as HitResult;
}

/** Fixed-window limits per user and per IP (PRD §10.6). Throws 429 with Retry-After. */
export async function enforceRateLimit(rule: RateLimitRule, ids: { userId?: string; ip: string }): Promise<void> {
  if (!hasAdminKey()) return;
  const keys = [`${rule.name}:ip:${ids.ip}`];
  if (ids.userId) keys.push(`${rule.name}:u:${ids.userId}`);
  const results = await Promise.all(keys.map((k) => hit(k, rule)));
  const blocked = results.find((r) => r && !r.allowed);
  if (blocked) {
    throw new AppError("rate_limited", undefined, { retryAfter: blocked.retryAfter }, {
      "retry-after": String(Math.max(1, blocked.retryAfter)),
    });
  }
}

export function clientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  const first = fwd?.split(",")[0]?.trim();
  return first || request.headers.get("x-real-ip") || "local";
}
