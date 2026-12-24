import { z } from "zod";
import { BUG_STATUSES, SETTABLE_STATUSES } from "./feedback";

const base = { id: z.number().int(), createdAt: z.string(), read: z.boolean() };

export const NotificationSchema = z.discriminatedUnion("kind", [
  z.object({
    ...base,
    kind: z.literal("deadline_moved"),
    assignmentId: z.uuid(),
    title: z.string(),
    courseNameHe: z.string(),
    courseNameEn: z.string().nullable(),
    from: z.string().nullable(),
    to: z.string(),
  }),
  z.object({ ...base, kind: z.literal("request_status"), requestId: z.uuid(), title: z.string(), status: z.enum(SETTABLE_STATUSES) }),
  /** `title`: the beginning of the report. */
  z.object({ ...base, kind: z.literal("bug_status"), bugId: z.uuid(), title: z.string(), status: z.enum(BUG_STATUSES) }),
  z.object({ ...base, kind: z.literal("question"), questionId: z.uuid(), promptHe: z.string(), promptEn: z.string().nullable() }),
]);
export type Notification = z.infer<typeof NotificationSchema>;

export const NotificationsResponse = z.object({
  items: z.array(NotificationSchema),
  /** Unread among `items`, so the dot never points at something the list doesn't show. */
  unread: z.number().int(),
  /** Our open questions this student hasn't answered or skipped: the dot on the feedback link. */
  openQuestions: z.number().int(),
});
export type NotificationsData = z.infer<typeof NotificationsResponse>;

const Id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
/** `upToId`: everything up to the newest one shown, so one arriving meanwhile stays unread. */
export const MarkReadBody = z.union([z.object({ ids: z.array(Id).min(1).max(50) }).strict(), z.object({ upToId: Id }).strict()]);
export type MarkRead = z.infer<typeof MarkReadBody>;
