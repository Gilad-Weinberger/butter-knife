import "server-only";
import type { GradescopeChoices, GradescopeImport, GradescopeImportResult } from "@/shared/contracts/gradescope";
import { findBase, gradescopeExternalId, gradescopeUrl, matchCourses, type MatchItem } from "@/shared/domain/gradescope-match";
import { adminDb } from "../db/admin";
import type { Json } from "../db/database.types";
import { AppError, fromDbError, notFound } from "../http/errors";
import { logger } from "../observability/logger";
import type { AssignmentItem } from "./moodle";
import { semesterWindow } from "./run";

/**
 * Gradescope through the companion extension (docs/adr/0004, docs/ingestion.md "Gradescope").
 * The extension reads the student's own course pages; the page (or the extension's schedule)
 * sends titles, dates and submitted or not here. They live on the student's own `gradescope`
 * feed: ingest_apply_assignments counts whatever an import leaves out as missed, so sharing
 * WebWork's `extension` feed would make the two syncs remove each other's assignments.
 */

const FEED_SECRET = "companion-extension"; // not a secret: the feed is never fetched
const HOST = "www.gradescope.com";
/** Homework may be due in the exam period, after the semester's last day. */
const AFTER_SEMESTER_MS = 30 * 86_400_000;

export async function findGradescopeFeed(userId: string, semester: string): Promise<string | null> {
  const { data, error } = await adminDb().from("feeds").select("id").eq("user_id", userId).eq("kind", "gradescope").eq("semester", semester).maybeSingle();
  if (error) throw fromDbError(error, "Feed");
  return data?.id ?? null;
}

export async function createGradescopeFeed(userId: string, semester: string): Promise<string> {
  const existing = await findGradescopeFeed(userId, semester);
  if (existing) return existing;
  const db = adminDb();
  const { data: sem } = await db.from("semesters").select("code").eq("code", semester).maybeSingle();
  if (!sem) throw new AppError("validation_failed", "Unknown semester");
  const { data, error } = await db.rpc("create_feed", {
    p_user_id: userId,
    p_kind: "gradescope",
    p_semester: semester,
    p_secret: FEED_SECRET,
    p_display_mask: "Gradescope · Chrome extension",
    p_host: HOST,
  });
  if (error || !data) throw fromDbError(error, "Feed");
  return data;
}

/** The page's assignments as canonical items, in the matched Technion courses and inside the semester. */
export function toGradescopeItems(body: GradescopeImport, courseNumbers: ReadonlyMap<string, string>, window: { from: Date; to: Date }): AssignmentItem[] {
  const to = window.to.getTime() + AFTER_SEMESTER_MS;
  return body.courses.flatMap((c) => {
    const number = courseNumbers.get(c.id);
    if (!number) return [];
    return c.assignments.flatMap((a) => {
      const due = Date.parse(a.dueAt);
      if (due < window.from.getTime() || due > to) return [];
      return [
        {
          course_number: number,
          course_name: c.fullName || c.shortName || number,
          source: "gradescope" as const,
          external_id: gradescopeExternalId(c.id, a.id),
          title: a.title,
          description_html: null,
          description_hash: null,
          url: gradescopeUrl(c.id, a.id),
          opens_at: a.opensAt ? new Date(a.opensAt).toISOString() : null,
          due_at: new Date(due).toISOString(),
        },
      ];
    });
  });
}

const gsCourseOf = (externalId: string | null) => /^gs:(\d+):/.exec(externalId ?? "")?.[1] ?? null;

/** What this feed last said about courses missing from an import (their page didn't load), so a failed read never counts as "removed". */
async function carryOver(feedId: string, inBody: ReadonlySet<string>, choices: GradescopeChoices): Promise<AssignmentItem[]> {
  const { data, error } = await adminDb()
    .from("feed_observations")
    .select("due_at, opens_at, assignments!inner(external_id, title, url, source, removed_at, courses!inner(number, name_he))")
    .eq("feed_id", feedId);
  if (error) throw fromDbError(error, "Assignment");
  return data.flatMap((o) => {
    const a = o.assignments;
    const gs = gsCourseOf(a.external_id);
    if (a.source !== "gradescope" || a.removed_at || !gs || inBody.has(gs)) return [];
    const choice = choices[gs];
    if (choice === null || (choice !== undefined && choice !== a.courses.number)) return [];
    return [
      {
        course_number: a.courses.number,
        course_name: a.courses.name_he,
        source: "gradescope" as const,
        external_id: a.external_id!,
        title: a.title,
        description_html: null,
        description_hash: null,
        url: a.url,
        opens_at: o.opens_at,
        due_at: o.due_at,
      },
    ];
  });
}

export async function importGradescope(userId: string, body: GradescopeImport, enrolled: ReadonlySet<string>, choices: GradescopeChoices): Promise<GradescopeImportResult> {
  const feedId = await findGradescopeFeed(userId, body.semester);
  if (!feedId) return { assignments: 0, courses: 0 }; // disconnected meanwhile
  const db = adminDb();
  // Matched again here: the request doesn't get to say which Technion course it writes to.
  const numbers = new Map(matchCourses(body.courses, body.semester, enrolled, choices).read.map((r) => [r.id, r.courseNumber]));
  const items = toGradescopeItems(body, numbers, await semesterWindow(body.semester));
  const inBody = new Set(body.courses.map((c) => c.id));
  const carried = await carryOver(feedId, inBody, choices);
  const { data: stats, error } = await db.rpc("ingest_apply_assignments", { p_feed_id: feedId, p_items: [...items, ...carried] as unknown as Json });
  if (error) throw new Error(`ingest_apply_assignments: ${error.code} ${error.message}`);

  const submitted = new Map(body.courses.flatMap((c) => c.assignments.map((a) => [gradescopeExternalId(c.id, a.id), a.submitted] as const)));
  if (items.length) {
    const { data: rows, error: rowsErr } = await db
      .from("assignments")
      .select("id, external_id, courses!inner(number)")
      .eq("semester", body.semester)
      .eq("source", "gradescope")
      .in("external_id", items.map((i) => i.external_id));
    if (rowsErr) throw fromDbError(rowsErr, "Assignment");
    const mine = rows.filter((r) => numbers.get(gsCourseOf(r.external_id) ?? "") === r.courses.number);
    const now = new Date().toISOString();
    // base_id and origin are left out: a new row gets the defaults, a known one keeps its choice.
    const { error: upErr } = await db
      .from("gradescope_items")
      .upsert(mine.map((r) => ({ user_id: userId, assignment_id: r.id, feed_id: feedId, submitted: submitted.get(r.external_id!) ?? false, seen_at: now })), { onConflict: "user_id,assignment_id" });
    if (upErr) throw fromDbError(upErr, "Assignment");
  }
  const parts = await regroup(userId, feedId, { numbers, choices });

  const now = new Date().toISOString();
  // Never polled by the server: the next import comes from the extension.
  await db
    .from("feeds")
    .update({ status: "ok", last_ok_at: now, last_polled_at: now, last_error_class: null, consecutive_failures: 0, next_poll_at: new Date(Date.now() + 30 * 86_400_000).toISOString() })
    .eq("id", feedId);
  logger.info("gradescope.import_ok", { ...(stats as Record<string, unknown>), items: items.length, carried: carried.length, parts });
  return { assignments: items.length, courses: numbers.size };
}

interface Row {
  assignment_id: string;
  base_id: string | null;
  origin: string;
  submitted: boolean;
}

/** What each assignment's status should follow: every Gradescope one itself, and every Moodle one its parts. */
export function submittedCounts(rows: readonly Row[], formerBases: Iterable<string> = []): Array<{ assignment_id: string; submitted: number; total: number }> {
  const out = rows.map((r) => ({ assignment_id: r.assignment_id, submitted: r.submitted ? 1 : 0, total: 1 }));
  const bases = new Map<string, { submitted: number; total: number }>();
  for (const r of rows) {
    if (!r.base_id) continue;
    const b = bases.get(r.base_id) ?? { submitted: 0, total: 0 };
    b.total++;
    if (r.submitted) b.submitted++;
    bases.set(r.base_id, b);
  }
  // A Moodle assignment that just lost its last part: undo what the sync had set.
  for (const id of formerBases) if (!bases.has(id)) bases.set(id, { submitted: 0, total: 1 });
  return [...out, ...[...bases].map(([assignment_id, c]) => ({ assignment_id, ...c }))];
}

/** Matches the student's Gradescope assignments to Moodle ones again (their own choices stay) and applies the statuses. */
async function regroup(userId: string, feedId: string, mapping?: { numbers: ReadonlyMap<string, string>; choices: GradescopeChoices }, formerBases: string[] = []): Promise<number> {
  const db = adminDb();
  const { data, error } = await db
    .from("gradescope_items")
    .select("assignment_id, base_id, origin, submitted, assignments!gradescope_items_assignment_id_fkey!inner(external_id, title, due_at, course_id, removed_at, courses!inner(number))")
    .eq("user_id", userId)
    .eq("feed_id", feedId);
  if (error) throw fromDbError(error, "Assignment");
  const former = new Set(formerBases);

  // The student matched the course elsewhere, or stopped importing it: its old rows go.
  const stale = new Set<string>();
  for (const r of data) {
    const gs = gsCourseOf(r.assignments.external_id);
    if (!mapping || !gs) continue;
    const number = mapping.numbers.get(gs) ?? mapping.choices[gs];
    if (number === undefined || number === r.assignments.courses.number) continue;
    stale.add(r.assignment_id);
    if (r.base_id) former.add(r.base_id);
  }
  if (stale.size) {
    const { error: delErr } = await db.from("gradescope_items").delete().eq("user_id", userId).in("assignment_id", [...stale]);
    if (delErr) throw fromDbError(delErr, "Assignment");
  }

  const live = data.filter((r) => !stale.has(r.assignment_id) && r.assignments.removed_at === null);
  const courseIds = [...new Set(live.map((r) => r.assignments.course_id))];
  let moodle: MatchItem[] = [];
  if (courseIds.length) {
    const { data: m, error: mErr } = await db.from("assignments").select("id, course_id, title, due_at").in("course_id", courseIds).eq("source", "moodle").is("removed_at", null);
    if (mErr) throw fromDbError(mErr, "Assignment");
    moodle = m.map((a) => ({ id: a.id, courseId: a.course_id, title: a.title, dueAt: a.due_at }));
  }
  const rows: Row[] = [];
  for (const r of live) {
    let base = r.base_id;
    if (r.origin !== "manual") {
      base = findBase({ id: r.assignment_id, courseId: r.assignments.course_id, title: r.assignments.title, dueAt: r.assignments.due_at }, moodle);
      if (base !== r.base_id) {
        const { error: upErr } = await db.from("gradescope_items").update({ base_id: base }).eq("user_id", userId).eq("assignment_id", r.assignment_id);
        if (upErr) throw fromDbError(upErr, "Assignment");
        if (r.base_id) former.add(r.base_id);
      }
    }
    rows.push({ assignment_id: r.assignment_id, base_id: base, origin: r.origin, submitted: r.submitted });
  }
  const counts = submittedCounts(rows, former);
  if (counts.length) {
    const { error: stErr } = await db.rpc("ingest_apply_gradescope_status", { p_feed_id: feedId, p_items: counts as unknown as Json });
    if (stErr) throw new Error(`ingest_apply_gradescope_status: ${stErr.code} ${stErr.message}`);
  }
  return rows.filter((r) => r.base_id).length;
}

/**
 * The student attaches Gradescope assignments to a Moodle one of the same course, separates them
 * (null), or hands them back to the automatic matching ("auto"). Several: the questions of one joined card.
 */
export async function setPartOf(userId: string, assignmentIds: string[], target: string | null): Promise<void> {
  const db = adminDb();
  const { data: rows, error } = await db
    .from("gradescope_items")
    .select("feed_id, base_id, assignments!gradescope_items_assignment_id_fkey!inner(course_id)")
    .eq("user_id", userId)
    .in("assignment_id", assignmentIds);
  if (error) throw fromDbError(error, "Assignment");
  const first = rows[0];
  if (!first || rows.length !== assignmentIds.length) throw notFound("Assignment");
  const auto = target === "auto";
  if (target && !auto) {
    const { data: base } = await db.from("assignments").select("id").eq("id", target).eq("source", "moodle").eq("course_id", first.assignments.course_id).is("removed_at", null).maybeSingle();
    if (!base) throw new AppError("validation_failed", "Not a Moodle assignment of the same course", { fieldErrors: { baseId: ["unknown"] } });
  }
  // "auto" keeps the current base for now: regroup() below matches it again.
  const update = auto ? { origin: "auto" } : { base_id: target, origin: "manual" };
  const { error: upErr } = await db.from("gradescope_items").update(update).eq("user_id", userId).in("assignment_id", assignmentIds);
  if (upErr) throw fromDbError(upErr, "Assignment");
  const former = auto ? [] : rows.flatMap((r) => (r.base_id && r.base_id !== target ? [r.base_id] : []));
  await regroup(userId, first.feed_id, undefined, former);
}
