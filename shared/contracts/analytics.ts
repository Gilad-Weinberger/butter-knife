import { z } from "zod";

/** Pages counted by name only: never an address, an id or a query string. */
export const ANALYTICS_PAGES = ["calendar", "assignment", "task", "settings", "feedback", "feature_request", "extension", "onboarding"] as const;
export type AnalyticsPage = (typeof ANALYTICS_PAGES)[number];

/** What the browser may report. Everything else is recorded by the server itself. */
export const AnalyticsEventBody = z.discriminatedUnion("event", [
  z.object({ event: z.literal("page_viewed"), page: z.enum(ANALYTICS_PAGES), step: z.string().regex(/^[a-z]{2,20}$/).optional() }).strict(),
  z.object({ event: z.literal("peek_opened"), kind: z.enum(["assignment", "task"]) }).strict(),
]);
export type AnalyticsEvent = z.infer<typeof AnalyticsEventBody>;
