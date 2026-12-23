import type { RateLimitRule } from "../http/rate-limit";

/**
 * Every limit for connected apps, per student. The database keeps its own cap on changed
 * rows (supabase/migrations/20261223120000_app_token_limits.sql). Explained in docs/mcp.md.
 */
const MINUTE = 60;
const DAY = 86_400;

export const REQUEST_LIMITS: readonly RateLimitRule[] = [{ name: "mcp.req.min", max: 60, windowSeconds: MINUTE }];
export const CALL_LIMITS: readonly RateLimitRule[] = [
  { name: "mcp.call.min", max: 30, windowSeconds: MINUTE },
  { name: "mcp.call.day", max: 300, windowSeconds: DAY },
];
/** On top of CALL_LIMITS, for tools that change something. */
export const WRITE_LIMITS: readonly RateLimitRule[] = [
  { name: "mcp.write.min", max: 15, windowSeconds: MINUTE },
  { name: "mcp.write.day", max: 60, windowSeconds: DAY },
];

/** Connecting and disconnecting. Per student and not per IP: a whole campus can share one address. */
export const CONSENT_LIMITS: readonly RateLimitRule[] = [{ name: "oauth.authorize", max: 10, windowSeconds: 600 }];
export const GRANTS_LIMITS: readonly RateLimitRule[] = [{ name: "oauth.grants", max: 30, windowSeconds: MINUTE }];
export const REVOKE_LIMITS: readonly RateLimitRule[] = [{ name: "oauth.revoke", max: 10, windowSeconds: MINUTE }];

export const MAX_BODY_BYTES = 32 * 1024;
/** Numbers, list entries and fields in one call's arguments: the largest tool takes six. */
export const MAX_INPUT_ELEMENTS = 20;
export const TOOL_TIMEOUT_MS = 10_000;
export const MAX_RESULT_CHARS = 20_000;
export const PAGE_SIZE = 30;
export const MAX_SCHEDULE_DAYS = 31;
export const MAX_NOTE_CHARS = 2_000;
export const MAX_DESCRIPTION_CHARS = 8_000;
export const MAX_NOTES_READ_CHARS = 6_000;
