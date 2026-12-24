import "server-only";
import { strToU8, zipSync } from "fflate";
import type { Session } from "../auth/session";
import { adminDb } from "../db/admin";
import { AppError, fromDbError } from "../http/errors";
import { logger, hashId } from "../observability/logger";
import { exportImages, imagesOf, purgeImages } from "./admin-images.service";

/**
 * Account export (PRD FR-PRIV, GDPR-style portability) and deletion (plan C13:
 * immediate hard delete; ON DELETE CASCADE removes everything, and the feeds
 * trigger destroys the Vault secrets first).
 */

const icsEscape = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const icsDate = (iso: string) => iso.replace(/[-:]/g, "").replace(/\.\d{3}/, "");

function toIcs(entries: Array<{ uid: string; title: string; start: string; end: string }>): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Butterknife//Export//EN", "CALSCALE:GREGORIAN"];
  const stamp = icsDate(new Date().toISOString());
  for (const e of entries) {
    // Keeps the old "cfpp" prefix on purpose: a new UID would duplicate events on re-import.
    lines.push("BEGIN:VEVENT", `UID:${e.uid}@cfpp`, `DTSTAMP:${stamp}`, `DTSTART:${icsDate(e.start)}`, `DTEND:${icsDate(e.end)}`, `SUMMARY:${icsEscape(e.title)}`, "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

export async function exportAccount(session: Session): Promise<Uint8Array> {
  const db = session.db;
  const uid = session.userId;
  const [profile, enrollments, feeds, states, estimates, tasks, blocks, overrides, events, gradescope, requests, votes, comments, answers, notifications, bugs, fileChoices, files, pictures] = await Promise.all([
    db.from("profiles").select("*").eq("id", uid).maybeSingle(),
    db.from("enrollments").select("source, hidden, color_override, created_at, courses(semester, number, name_he, name_en)").eq("user_id", uid),
    db.from("feeds").select("kind, semester, display_mask, host, status, created_at, last_ok_at").eq("user_id", uid),
    db.from("assignment_states").select("assignment_id, task_id, status, progress, notes, updated_at, assignments(title, due_at)").eq("owner_user_id", uid),
    db.from("personal_estimates").select("assignment_id, hours, updated_at").eq("user_id", uid),
    db.from("custom_tasks").select("*").eq("user_id", uid),
    db.from("work_blocks").select("id, assignment_id, task_id, starts_at, ends_at, note, done").eq("user_id", uid),
    db.from("user_assignment_overrides").select("assignment_id, due_at, origin").eq("user_id", uid),
    db.from("calendar_events").select("kind, title, location, starts_at, ends_at, all_day").eq("user_id", uid),
    db.from("gradescope_items").select("assignment_id, base_id, origin, submitted, seen_at, assignments!gradescope_items_assignment_id_fkey(title, due_at)").eq("user_id", uid),
    db.from("feature_requests").select("title, body, status, votes, created_at, published_at, feedback_images(path)").eq("author_id", uid),
    db.from("feature_votes").select("request_id, created_at").eq("user_id", uid),
    db.from("feature_comments").select("request_id, body, created_at").eq("author_id", uid),
    db.from("feedback_answers").select("question_id, option_ids, body, skipped, created_at").eq("user_id", uid),
    db.from("notifications").select("kind, payload, created_at, read_at").eq("user_id", uid),
    db.from("bug_reports").select("body, page, browser, status, created_at, status_changed_at, feedback_images(path)").eq("reporter_id", uid),
    db.from("assignment_file_choices").select("assignment_id, module_ids, updated_at").eq("user_id", uid),
    db.from("assignment_files").select("assignment_id, course_url, files, fetched_at").eq("user_id", uid),
    exportImages(uid),
  ]);
  for (const r of [profile, enrollments, feeds, states, estimates, tasks, blocks, overrides, events, gradescope, requests, votes, comments, answers, notifications, bugs, fileChoices, files]) {
    if (r.error) throw fromDbError(r.error);
  }

  const json = (v: unknown) => strToU8(JSON.stringify(v, null, 2));
  const deadlines = (states.data ?? [])
    .filter((s) => s.assignments)
    .map((s) => ({ uid: `due-${s.assignment_id}`, title: s.assignments!.title, start: s.assignments!.due_at, end: s.assignments!.due_at }));
  const blockTitles = new Map((tasks.data ?? []).map((t) => [t.id, t.title]));
  for (const s of states.data ?? []) if (s.assignment_id && s.assignments) blockTitles.set(s.assignment_id, s.assignments.title);
  const ics = toIcs([
    ...deadlines,
    ...(blocks.data ?? []).map((b) => ({
      uid: `block-${b.id}`,
      title: `⏱ ${blockTitles.get((b.assignment_id ?? b.task_id) as string) ?? "Work block"}`,
      start: b.starts_at,
      end: b.ends_at,
    })),
  ]);

  return zipSync({
    "README.txt": strToU8(
      "ButterKnife data export\n\nJSON files hold everything stored about your account. calendar.ics holds your deadlines and work blocks. pictures/ holds the pictures you added to requests and bug reports.\nFeed links are secrets and are not included; only their masked form is.\n",
    ),
    "profile.json": json({ email: session.email, ...profile.data }),
    "enrollments.json": json(enrollments.data),
    "feeds.json": json(feeds.data),
    "assignment-states.json": json(states.data),
    "estimates.json": json(estimates.data),
    "tasks.json": json(tasks.data),
    "work-blocks.json": json(blocks.data),
    "deadline-overrides.json": json(overrides.data),
    "calendar-events.json": json(events.data),
    "gradescope.json": json(gradescope.data),
    "feature-requests.json": json(requests.data),
    "feature-votes.json": json(votes.data),
    "feature-comments.json": json(comments.data),
    "feedback-answers.json": json(answers.data),
    "bug-reports.json": json(bugs.data),
    "assignment-file-choices.json": json(fileChoices.data),
    "assignment-files.json": json(files.data),
    // Already compressed: stored as they are.
    ...Object.fromEntries(pictures.map((p) => [`pictures/${p.name}`, [p.bytes, { level: 0 }] as [Uint8Array, { level: 0 }]])),
    "notifications.json": json(notifications.data),
    "calendar.ics": strToU8(ics),
  });
}

export async function deleteAccount(session: Session): Promise<void> {
  const admin = adminDb();
  const pictures = await imagesOf(session.userId, "all");
  await admin.from("audit_log").insert({ actor_id: null, action: "account.delete", target_type: "user", target_id: hashId(session.userId) });
  const { error } = await admin.auth.admin.deleteUser(session.userId);
  if (error) {
    logger.error("account.delete_failed", { status: error.status });
    throw new AppError("internal", "Account deletion failed");
  }
  await purgeImages(pictures);
}
