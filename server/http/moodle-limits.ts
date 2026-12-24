import type { RateLimitRule } from "./rate-limit";

/** Per student: every call here reaches Moodle with their own key. */
export const HOMEWORK_READ_LIMITS: readonly RateLimitRule[] = [{ name: "moodle.homework", max: 60, windowSeconds: 600 }];
export const FILES_READ_LIMITS: readonly RateLimitRule[] = [{ name: "moodle.files", max: 60, windowSeconds: 600 }];
export const FILES_FILL_LIMITS: readonly RateLimitRule[] = [{ name: "moodle.fill", max: 10, windowSeconds: 600 }];
export const FILE_OPEN_LIMITS: readonly RateLimitRule[] = [{ name: "moodle.file", max: 60, windowSeconds: 600 }];
export const FILES_CHOOSE_LIMITS: readonly RateLimitRule[] = [{ name: "moodle.choose", max: 30, windowSeconds: 3600 }];
export const UPLOAD_LIMITS: readonly RateLimitRule[] = [{ name: "moodle.upload", max: 30, windowSeconds: 3600 }];
export const SUBMIT_LIMITS: readonly RateLimitRule[] = [{ name: "moodle.submit", max: 10, windowSeconds: 3600 }];
