import type { RateLimitRule } from "./rate-limit";

/** Per student and not per IP (enforceUserLimits): a whole campus can share one address. */
export const REQUEST_LIMITS: readonly RateLimitRule[] = [
  { name: "feedback.request.hour", max: 5, windowSeconds: 3600 },
  { name: "feedback.request.day", max: 15, windowSeconds: 86_400 },
];
export const DELETE_LIMITS: readonly RateLimitRule[] = [{ name: "feedback.delete", max: 30, windowSeconds: 60 }];
export const VOTE_LIMITS: readonly RateLimitRule[] = [{ name: "feedback.vote", max: 60, windowSeconds: 60 }];
export const ANSWER_LIMITS: readonly RateLimitRule[] = [{ name: "feedback.answer", max: 30, windowSeconds: 60 }];
export const READ_LIMITS: readonly RateLimitRule[] = [{ name: "notifications.read", max: 60, windowSeconds: 60 }];
