import "server-only";
import { z } from "zod";
import { BUG_STATUSES, SETTABLE_STATUSES } from "@/shared/contracts/feedback";
import type { MarkRead, Notification, NotificationsData } from "@/shared/contracts/notifications";
import type { Session } from "../auth/session";
import { fromDbError } from "../http/errors";
import { listOpenQuestions } from "./feedback.service";

/**
 * The bell. Rows are written by the database (a moved deadline, a request's or a bug
 * report's status, a new question) and hold ids only; what they point to is looked up here, as the student.
 */
const READ = 50;
const SHOW = 30;

const Payload = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("deadline_moved"), assignmentId: z.uuid(), from: z.string().nullish(), to: z.string() }),
  z.object({ kind: z.literal("request_status"), requestId: z.uuid(), status: z.enum(SETTABLE_STATUSES) }),
  z.object({ kind: z.literal("bug_status"), bugId: z.uuid(), status: z.enum(BUG_STATUSES) }),
  z.object({ kind: z.literal("question"), questionId: z.uuid() }),
]);

export interface NotificationRow {
  id: number;
  kind: string;
  payload: unknown;
  created_at: string;
  read_at: string | null;
}
export interface Lookup {
  /** Only what the student should still hear about. */
  assignments: Map<string, { title: string; courseNameHe: string; courseNameEn: string | null }>;
  requests: Map<string, string>;
  bugs: Map<string, string>;
  questions: Map<string, { promptHe: string; promptEn: string | null }>;
}

const parse = (r: NotificationRow) => {
  const p = Payload.safeParse({ ...(typeof r.payload === "object" ? r.payload : null), kind: r.kind });
  return p.success ? p.data : null;
};

/** The first line of a report, short enough for the bell. */
export function excerpt(body: string): string {
  const line = body.split("\n")[0]!.trim();
  const letters = [...line];
  return letters.length > 60 ? `${letters.slice(0, 59).join("").trimEnd()}…` : line;
}

/** Rows whose subject is gone, hidden or closed are dropped. */
export function buildNotifications(rows: NotificationRow[], found: Lookup): Notification[] {
  const out: Notification[] = [];
  for (const r of rows) {
    const p = parse(r);
    const base = { id: r.id, createdAt: r.created_at, read: r.read_at !== null };
    if (p?.kind === "deadline_moved") {
      const a = found.assignments.get(p.assignmentId);
      if (a) out.push({ ...base, kind: p.kind, assignmentId: p.assignmentId, ...a, from: p.from ?? null, to: p.to });
    } else if (p?.kind === "request_status") {
      const title = found.requests.get(p.requestId);
      if (title !== undefined) out.push({ ...base, kind: p.kind, requestId: p.requestId, title, status: p.status });
    } else if (p?.kind === "bug_status") {
      const title = found.bugs.get(p.bugId);
      if (title !== undefined) out.push({ ...base, kind: p.kind, bugId: p.bugId, title, status: p.status });
    } else if (p?.kind === "question") {
      const q = found.questions.get(p.questionId);
      if (q) out.push({ ...base, kind: p.kind, questionId: p.questionId, ...q });
    }
    if (out.length === SHOW) break;
  }
  return out;
}

export async function listNotifications(session: Session): Promise<NotificationsData> {
  const { db, userId } = session;
  const [rows, open] = await Promise.all([
    db.from("notifications").select("id, kind, payload, created_at, read_at").eq("user_id", userId).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(READ),
    listOpenQuestions(session),
  ]);
  if (rows.error) throw fromDbError(rows.error, "Notification");

  const assignmentIds = new Set<string>();
  const requestIds = new Set<string>();
  const bugIds = new Set<string>();
  const questionIds = new Set<string>();
  for (const r of rows.data) {
    const p = parse(r);
    if (p?.kind === "deadline_moved") assignmentIds.add(p.assignmentId);
    else if (p?.kind === "request_status") requestIds.add(p.requestId);
    else if (p?.kind === "bug_status") bugIds.add(p.bugId);
    else if (p?.kind === "question") questionIds.add(p.questionId);
  }
  const none = { data: [], error: null };
  const [assignments, hidden, ignored, requests, bugs, questions] = await Promise.all([
    assignmentIds.size
      ? db.from("assignments").select("id, title, course_id, courses!inner(name_he, name_en)").in("id", [...assignmentIds]).is("removed_at", null)
      : none,
    assignmentIds.size ? db.from("enrollments").select("course_id").eq("user_id", userId).eq("hidden", true) : none,
    assignmentIds.size
      ? db.from("assignment_states").select("assignment_id").eq("owner_user_id", userId).eq("status", "ignored").in("assignment_id", [...assignmentIds])
      : none,
    requestIds.size ? db.from("feature_requests").select("id, title").eq("author_id", userId).in("id", [...requestIds]) : none,
    bugIds.size ? db.from("bug_reports").select("id, body").eq("reporter_id", userId).in("id", [...bugIds]) : none,
    questionIds.size ? db.from("feedback_questions").select("id, prompt_he, prompt_en").eq("status", "open").in("id", [...questionIds]) : none,
  ]);
  for (const r of [assignments, hidden, ignored, requests, bugs, questions]) if (r.error) throw fromDbError(r.error, "Notification");

  const hiddenCourses = new Set((hidden.data ?? []).map((e) => e.course_id));
  const ignoredIds = new Set((ignored.data ?? []).map((s) => s.assignment_id));
  const items = buildNotifications(rows.data, {
    assignments: new Map(
      (assignments.data ?? [])
        .filter((a) => !hiddenCourses.has(a.course_id) && !ignoredIds.has(a.id))
        .map((a) => [a.id, { title: a.title, courseNameHe: a.courses.name_he, courseNameEn: a.courses.name_en }]),
    ),
    requests: new Map((requests.data ?? []).map((r) => [r.id, r.title])),
    bugs: new Map((bugs.data ?? []).map((b) => [b.id, excerpt(b.body)])),
    questions: new Map((questions.data ?? []).map((q) => [q.id, { promptHe: q.prompt_he, promptEn: q.prompt_en }])),
  });
  return { items, unread: items.filter((n) => !n.read).length, openQuestions: open.length };
}

export async function markRead(session: Session, body: MarkRead): Promise<void> {
  const update = session.db.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", session.userId).is("read_at", null);
  const { error } = await ("ids" in body ? update.in("id", body.ids) : update.lte("id", body.upToId));
  if (error) throw fromDbError(error, "Notification");
}
