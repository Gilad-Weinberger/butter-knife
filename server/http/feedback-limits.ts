import type { RateLimitRule } from "./rate-limit";

/** Per student and not per IP (enforceUserLimits): a whole campus can share one address. */
export const REQUEST_LIMITS: readonly RateLimitRule[] = [
  { name: "feedback.request.hour", max: 20, windowSeconds: 3600 },
  { name: "feedback.request.day", max: 50, windowSeconds: 86_400 },
];
export const IMAGE_LIMITS: readonly RateLimitRule[] = [{ name: "feedback.image", max: 20, windowSeconds: 3600 }];
export const BUG_LIMITS: readonly RateLimitRule[] = [{ name: "feedback.bug", max: 10, windowSeconds: 3600 }];
export const DELETE_LIMITS: readonly RateLimitRule[] = [{ name: "feedback.delete", max: 30, windowSeconds: 60 }];
export const VOTE_LIMITS: readonly RateLimitRule[] = [{ name: "feedback.vote", max: 60, windowSeconds: 60 }];
export const COMMENT_LIMITS: readonly RateLimitRule[] = [
  { name: "feedback.comment.short", max: 30, windowSeconds: 600 },
  { name: "feedback.comment.day", max: 200, windowSeconds: 86_400 },
];
export const ANSWER_LIMITS: readonly RateLimitRule[] = [{ name: "feedback.answer", max: 30, windowSeconds: 60 }];
export const READ_LIMITS: readonly RateLimitRule[] = [{ name: "notifications.read", max: 60, windowSeconds: 60 }];
