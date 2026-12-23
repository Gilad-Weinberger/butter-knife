import "server-only";
import { z } from "zod";
import type {
  CreateTaskBody,
  Item,
  ItemDetail,
  ItemPart,
  ItemsData,
  Notes,
  PatchState,
  PatchTaskBody,
  StateResult,
  SuggestedSlots,
} from "@/shared/contracts/planning";
import { rankFocus, suggestedSessionMinutes } from "@/shared/domain/focus";
import { checkNotesDoc } from "@/shared/domain/notes";
import { foldParts, groupState, isSeparated, joinedItem, joinQuestions, joinSettings, toPart, withParts, type JoinSettings, type PartRow } from "@/shared/domain/item-parts";
import { grppCourseUrl } from "@/shared/domain/item-link";
import { findFreeSlots } from "@/shared/domain/slots";
import { applyCoupling, IGNORED, statusForProgress, type Status } from "@/shared/domain/status";
import type { Session } from "../auth/session";
import type { Database, Json } from "../db/database.types";
import { AppError, fromDbError, notFound } from "../http/errors";
import { track } from "../observability/analytics";
import { logger } from "../observability/logger";
import { PrefsSchema } from "@/shared/contracts/me";
import { effectiveMuted } from "@/shared/domain/source-choice";
import { enrolledCourses, midtermsInRange, resolveSemester, type EnrolledCourse } from "./semester-scope";

type StateRow = Database["public"]["Tables"]["assignment_states"]["Row"];
/** Everything but the staff's text, which only assignmentText() returns. */
type AssignmentRow = Omit<Database["public"]["Tables"]["assignments"]["Row"], "description_html">;
type TaskRow = Database["public"]["Tables"]["custom_tasks"]["Row"];
type Ref = { kind: "assignment" | "task"; id: string };

const RECENT_MS = 72 * 3600_000;
const REMOVED_VISIBLE_MS = 14 * 86_400_000;
const STATE_COLUMNS = "id, assignment_id, task_id, status, progress, success_rate, version, notes_version, archived_at";

// The database refuses "*" on this table: description_html is not readable directly.
const ASSIGNMENT_COLUMNS =
  "id, semester, course_id, source, external_id, title, description_hash, url, opens_at, due_at, due_changed_at, first_seen_at, updated_at, removed_at";

const recent = (iso: string | null, now: number) => (iso ? now - new Date(iso).getTime() < RECENT_MS : false);
const minutesBetween = (a: string, b: string) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60_000);

function courseRef(c: EnrolledCourse | undefined) {
  return c ? { id: c.id, number: c.number, nameHe: c.nameHe, nameEn: c.nameEn, colorIndex: c.colorIndex } : null;
}

/** Parses `If-Match: "3"` / `W/"3"` / `3`. */
export function parseIfMatch(header: string | null): number | null {
  if (!header) return null;
  const m = /^(?:W\/)?"?(\d+)"?$/.exec(header.trim());
  return m ? Number(m[1]) : null;
}

// ---------------------------------------------------------------------------
// Items (sidebar): assignments of enrolled courses + custom tasks
// ---------------------------------------------------------------------------

/** A WebWork set synced by the extension (`ww:` ids): its status and progress are WebWork's. */
export function isProgressSynced(a: Pick<AssignmentRow, "source" | "external_id">): boolean {
  return a.source === "webwork" && (a.external_id ?? "").startsWith("ww:");
}

/** A WebWork set before its open time: hidden until it opens. */
export function notYetOpen(a: Pick<AssignmentRow, "source" | "opens_at">, now: number): boolean {
  return a.source === "webwork" && a.opens_at !== null && Date.parse(a.opens_at) > now;
}

/** The student's own Gradescope rows: which of those assignments are theirs, submitted, and part of which Moodle one. */
async function gradescopeRows(session: Session, filter: { courseId?: string; baseId?: string } = {}) {
  let q = session.db
    .from("gradescope_items")
    .select(`assignment_id, base_id, submitted, origin, assignments!gradescope_items_assignment_id_fkey!inner(${ASSIGNMENT_COLUMNS})`)
    .eq("user_id", session.userId);
  if (filter.courseId) q = q.eq("assignments.course_id", filter.courseId);
  if (filter.baseId) q = q.eq("base_id", filter.baseId);
  const { data, error } = await q;
  if (error) throw fromDbError(error, "Assignment");
  return data.map((r): PartRow & { assignment: AssignmentRow } => ({
    assignmentId: r.assignment_id,
    baseId: r.base_id,
    submitted: r.submitted,
    manual: r.origin === "manual",
    externalId: r.assignments.external_id,
    firstSeenAt: r.assignments.first_seen_at,
    assignment: r.assignments,
  }));
}

/** Which Gradescope assignments the student wants joined into one card (Settings → Plugins → Moodle). */
async function loadJoinSettings(session: Session): Promise<JoinSettings> {
  const { data, error } = await session.db.from("profiles").select("prefs").eq("id", session.userId).maybeSingle();
  if (error) throw fromDbError(error, "Profile");
  return joinSettings(PrefsSchema.safeParse(data?.prefs).data ?? {});
}

type GradescopeRow = Awaited<ReturnType<typeof gradescopeRows>>[number];

/** Where one Gradescope assignment is shown: in a Moodle card, in a joined card (first question first), or on its own. */
async function gradescopePlace(session: Session, a: AssignmentRow, course: EnrolledCourse): Promise<{ row: GradescopeRow; base: { id: string; title: string } | null; group: GradescopeRow[] }> {
  const [rows, settings] = await Promise.all([gradescopeRows(session, { courseId: a.course_id }), loadJoinSettings(session)]);
  const row = rows.find((r) => r.assignmentId === a.id);
  if (!row) throw notFound("Assignment"); // a classmate's account reported it, not this student's
  const baseIds = settings.twins && !course.mutedSources.includes("moodle") ? [...new Set(rows.flatMap((r) => r.baseId ?? []))] : [];
  const bases = new Map<string, { id: string; title: string }>();
  if (baseIds.length) {
    const { data, error } = await session.db.from("assignments").select("id, title").in("id", baseIds).is("removed_at", null);
    if (error) throw fromDbError(error, "Assignment");
    for (const b of data) bases.set(b.id, b);
  }
  const base = row.baseId ? (bases.get(row.baseId) ?? null) : null;
  if (base || a.removed_at || !settings.questions) return { row, base, group: [] };
  const free = rows.filter((r) => !r.assignment.removed_at && !isSeparated(r) && !(r.baseId && bases.has(r.baseId)));
  const groups = joinQuestions(free.map((r) => ({ id: r.assignmentId, courseId: r.assignment.course_id, title: r.assignment.title, dueAt: r.assignment.due_at, externalId: r.externalId, firstSeenAt: r.firstSeenAt, row: r })));
  return { row, base, group: groups.find((g) => g.some((q) => q.id === a.id))?.map((q) => q.row) ?? [] };
}

/** The questions behind a joined card, when this assignment leads one; otherwise none. */
async function ledGroup(session: Session, a: AssignmentRow, course: EnrolledCourse): Promise<GradescopeRow[]> {
  if (a.source !== "gradescope") return [];
  const { group } = await gradescopePlace(session, a, course);
  return group[0]?.assignmentId === a.id ? group : [];
}

/** The assignments one card stands for: itself, or every question joined into it. */
export async function cardAssignmentIds(session: Session, id: string): Promise<string[]> {
  const a = await loadAssignment(session, id);
  const course = await courseById(session, a.course_id);
  const group = course ? await ledGroup(session, a, course) : [];
  return group.length ? group.map((r) => r.assignmentId) : [id];
}

/** grades.cs links are built here, never taken from the calendar feed: those could carry a session. */
function assignmentUrl(a: Pick<AssignmentRow, "source" | "url" | "semester">, course: EnrolledCourse | undefined): string | null {
  return a.source === "grpp" ? grppCourseUrl(course?.number, a.semester) : a.url;
}

export async function listItems(session: Session, semesterParam?: string): Promise<ItemsData> {
  const semester = await resolveSemester(session, semesterParam);
  if (!semester) return { items: [], focus: [] };
  const db = session.db;
  const courses = await enrolledCourses(session, semester);
  const byCourse = new Map(courses.map((c) => [c.id, c]));
  const courseIds = courses.map((c) => c.id);
  const now = Date.now();

  const [assignmentsRes, tasksRes, overridesRes, statesRes, estimatesRes, blocksRes] = await Promise.all([
    courseIds.length
      ? db
          .from("assignments")
          .select(ASSIGNMENT_COLUMNS)
          .in("course_id", courseIds)
          .or(`removed_at.is.null,removed_at.gt.${new Date(now - REMOVED_VISIBLE_MS).toISOString()}`)
      : Promise.resolve({ data: [] as AssignmentRow[], error: null }),
    db.from("custom_tasks").select("*").eq("user_id", session.userId).is("deleted_at", null),
    db.from("user_assignment_overrides").select("assignment_id, due_at").eq("user_id", session.userId),
    db.from("assignment_states").select(STATE_COLUMNS).eq("owner_user_id", session.userId).is("archived_at", null),
    db.from("personal_estimates").select("assignment_id, hours").eq("user_id", session.userId),
    db.from("work_blocks").select("assignment_id, task_id, starts_at, ends_at").eq("user_id", session.userId),
  ]);
  for (const r of [assignmentsRes, tasksRes, overridesRes, statesRes, estimatesRes, blocksRes]) {
    if (r.error) throw fromDbError(r.error);
  }

  const overrides = new Map((overridesRes.data ?? []).map((o) => [o.assignment_id, o.due_at]));
  const estimates = new Map((estimatesRes.data ?? []).map((e) => [e.assignment_id, Number(e.hours)]));
  const states = new Map<string, Pick<StateRow, "status" | "progress" | "success_rate" | "version">>();
  for (const s of statesRes.data ?? []) states.set((s.assignment_id ?? s.task_id) as string, s);
  const planned = new Map<string, number>();
  for (const b of blocksRes.data ?? []) {
    const key = (b.assignment_id ?? b.task_id) as string;
    planned.set(key, (planned.get(key) ?? 0) + minutesBetween(b.starts_at, b.ends_at));
  }

  let items: Item[] = [];
  for (const a of assignmentsRes.data ?? []) {
    if (notYetOpen(a, now)) continue; // a WebWork set appears once it opens
    if (byCourse.get(a.course_id)?.mutedSources.includes(a.source)) continue; // source turned off for this course
    const st = states.get(a.id);
    const personal = overrides.get(a.id) ?? null;
    items.push({
      kind: "assignment",
      id: a.id,
      title: a.title,
      course: courseRef(byCourse.get(a.course_id)),
      source: a.source,
      dueAt: personal ?? a.due_at,
      canonicalDueAt: a.due_at,
      extended: personal !== null && personal !== a.due_at,
      opensAt: a.opens_at,
      url: assignmentUrl(a, byCourse.get(a.course_id)),
      status: (st?.status ?? "not_started") as Status,
      progress: st?.progress ?? 0,
      progressSynced: isProgressSynced(a),
      successRate: st?.success_rate ?? null,
      version: st?.version ?? 0,
      isNew: recent(a.first_seen_at, now),
      movedAt: recent(a.due_changed_at, now) ? a.due_changed_at : null,
      removed: a.removed_at !== null,
      plannedMinutes: planned.get(a.id) ?? 0,
      estimateHours: estimates.get(a.id) ?? null,
      parts: [],
    });
  }
  // Gradescope: only what the student's own account reported, parts folded into their Moodle card.
  if (items.some((i) => i.source === "gradescope")) {
    const [rows, settings] = await Promise.all([gradescopeRows(session), loadJoinSettings(session)]);
    items = foldParts(items, rows, settings);
  }
  for (const t of tasksRes.data ?? []) {
    const course = t.course_id ? byCourse.get(t.course_id) : undefined;
    if (t.course_id && !course) continue; // a task for a course in another semester (or hidden)
    const st = states.get(t.id);
    items.push(taskItem(t, course, st, planned.get(t.id) ?? 0, now));
  }
  items.sort((x, y) => (x.dueAt ?? "9999").localeCompare(y.dueAt ?? "9999"));

  const focus = rankFocus(
    items
      .filter((i) => !i.removed)
      .map((i) => ({ id: i.id, status: i.status, progress: i.progress, dueAt: i.dueAt ? new Date(i.dueAt) : null, estimateHours: i.estimateHours })),
    new Date(now),
  );
  return { items, focus };
}

function taskItem(
  t: TaskRow,
  course: EnrolledCourse | undefined,
  st: Pick<StateRow, "status" | "progress" | "version"> | undefined,
  plannedMinutes: number,
  now: number,
): Item {
  return {
    kind: "task",
    id: t.id,
    title: t.title,
    course: courseRef(course),
    source: "task",
    dueAt: t.due_at,
    canonicalDueAt: t.due_at,
    extended: false,
    opensAt: null,
    url: null,
    status: (st?.status ?? "not_started") as Status,
    progress: st?.progress ?? 0,
    progressSynced: false,
    successRate: null,
    version: st?.version ?? 0,
    isNew: recent(t.created_at, now),
    movedAt: null,
    removed: false,
    plannedMinutes,
    estimateHours: t.estimate_hours === null ? null : Number(t.estimate_hours),
    parts: [],
  };
}

// ---------------------------------------------------------------------------
// Detail
// ---------------------------------------------------------------------------

async function loadState(session: Session, ref: Ref): Promise<StateRow | null> {
  const { data, error } = await session.db
    .from("assignment_states")
    .select("*")
    .eq(ref.kind === "assignment" ? "assignment_id" : "task_id", ref.id)
    .eq("owner_user_id", session.userId)
    .is("archived_at", null)
    .maybeSingle();
  if (error) throw fromDbError(error);
  return data;
}

async function loadAssignment(session: Session, id: string): Promise<AssignmentRow> {
  const { data, error } = await session.db.from("assignments").select(ASSIGNMENT_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw fromDbError(error, "Assignment");
  if (!data) throw notFound("Assignment");
  return data;
}

/**
 * The text course staff wrote, only when one of the student's own connections delivered the
 * assignment. It is an extra: if it can't be read, the item opens without it.
 */
export async function assignmentText(session: Session, id: string): Promise<string | null> {
  const { data, error } = await session.db.rpc("assignment_text", { p_assignment_id: id });
  if (error) {
    logger.warn("assignment_text.failed", { code: error.code });
    return null;
  }
  return data;
}

async function loadTask(session: Session, id: string): Promise<TaskRow> {
  const { data, error } = await session.db
    .from("custom_tasks")
    .select("*")
    .eq("id", id)
    .eq("user_id", session.userId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw fromDbError(error, "Task");
  if (!data) throw notFound("Task");
  return data;
}

async function courseById(session: Session, courseId: string | null): Promise<EnrolledCourse | undefined> {
  if (!courseId) return undefined;
  const { data } = await session.db
    .from("enrollments")
    .select("hidden, color_override, muted_sources, courses!inner(id, number, name_he, name_en, color_index, semester)")
    .eq("user_id", session.userId)
    .eq("course_id", courseId)
    .maybeSingle();
  if (!data) return undefined;
  return {
    id: data.courses.id,
    number: data.courses.number,
    nameHe: data.courses.name_he,
    nameEn: data.courses.name_en,
    colorIndex: data.color_override ?? data.courses.color_index,
    hidden: data.hidden,
    mutedSources: effectiveMuted(data.courses, data.muted_sources),
  };
}

export async function getItem(session: Session, ref: Ref): Promise<ItemDetail> {
  const db = session.db;
  const now = Date.now();
  const [state, blocksRes] = await Promise.all([
    loadState(session, ref),
    db
      .from("work_blocks")
      .select("id, assignment_id, task_id, starts_at, ends_at, note, done")
      .eq("user_id", session.userId)
      .eq(ref.kind === "assignment" ? "assignment_id" : "task_id", ref.id)
      .order("starts_at"),
  ]);
  if (blocksRes.error) throw fromDbError(blocksRes.error);
  const blocks = (blocksRes.data ?? []).map(toBlock);
  const plannedMinutes = blocks.reduce((n, b) => n + minutesBetween(b.startsAt, b.endsAt), 0);

  if (ref.kind === "task") {
    const t = await loadTask(session, ref.id);
    const base = taskItem(t, await courseById(session, t.course_id), state ?? undefined, plannedMinutes, now);
    return {
      ...base,
      descriptionHtml: null,
      versions: [],
      blocks,
      notesVersion: state?.notes_version ?? 0,
      suggestedSessionMinutes: suggestedSessionMinutes(null, base.estimateHours),
      pulse: null,
      partOf: null,
      separated: false,
    };
  }

  const a = await loadAssignment(session, ref.id);
  const [course, overrideRes, estimateRes, versionsRes, pulseRes, descriptionHtml] = await Promise.all([
    courseById(session, a.course_id),
    db.from("user_assignment_overrides").select("due_at").eq("user_id", session.userId).eq("assignment_id", a.id).maybeSingle(),
    db.from("personal_estimates").select("hours").eq("user_id", session.userId).eq("assignment_id", a.id).maybeSingle(),
    db.from("assignment_versions").select("field, old_value, new_value, detected_at").eq("assignment_id", a.id).order("detected_at", { ascending: false }).limit(50),
    db.rpc("assignment_pulse", { p_assignment_id: a.id }),
    assignmentText(session, a.id),
  ]);
  if (!course) throw notFound("Assignment"); // enrolled but hidden, or not enrolled
  if (course.mutedSources.includes(a.source)) throw notFound("Assignment"); // its source is off for this course
  const { parts, partOf, separated, group } = await partsOf(session, a, course, state);
  const personal = overrideRes.data?.due_at ?? null;
  const estimate = estimateRes.data ? Number(estimateRes.data.hours) : null;
  const pulse = (pulseRes.data ?? null) as Record<string, unknown> | null;
  const crowdMedian = typeof pulse?.hoursMedian === "number" ? pulse.hoursMedian : null;
  const detail: ItemDetail = {
    kind: "assignment",
    id: a.id,
    title: a.title,
    course: courseRef(course),
    source: a.source,
    dueAt: personal ?? a.due_at,
    canonicalDueAt: a.due_at,
    extended: personal !== null && personal !== a.due_at,
    opensAt: a.opens_at,
    url: assignmentUrl(a, course),
    status: (state?.status ?? "not_started") as Status,
    progress: state?.progress ?? 0,
    progressSynced: isProgressSynced(a),
    successRate: state?.success_rate ?? null,
    version: state?.version ?? 0,
    isNew: recent(a.first_seen_at, now),
    movedAt: recent(a.due_changed_at, now) ? a.due_changed_at : null,
    removed: a.removed_at !== null,
    plannedMinutes,
    estimateHours: estimate,
    descriptionHtml,
    versions: (versionsRes.data ?? []).map((v) => ({ field: v.field, oldValue: v.old_value, newValue: v.new_value, detectedAt: v.detected_at })),
    blocks,
    notesVersion: state?.notes_version ?? 0,
    suggestedSessionMinutes: suggestedSessionMinutes(crowdMedian, estimate),
    pulse,
    parts: [],
    partOf,
    separated,
  };
  const card = group.length ? joinedItem(detail, group, (id) => parts.find((p) => p.id === id)?.submitted ?? false) : withParts(detail, parts);
  // Time planned on a single part shows on the card that stands for it.
  const others = parts.filter((p) => p.id !== a.id).map((p) => p.id);
  if (others.length === 0) return card;
  const { data: more, error: moreErr } = await db.from("work_blocks").select("id, assignment_id, task_id, starts_at, ends_at, note, done").eq("user_id", session.userId).in("assignment_id", others);
  if (moreErr) throw fromDbError(moreErr);
  const all = [...blocks, ...more.map(toBlock)].sort((x, y) => Date.parse(x.startsAt) - Date.parse(y.startsAt));
  return { ...card, blocks: all, plannedMinutes: all.reduce((n, b) => n + minutesBetween(b.startsAt, b.endsAt), 0) };
}

const toBlock = (b: Pick<Database["public"]["Tables"]["work_blocks"]["Row"], "id" | "assignment_id" | "task_id" | "starts_at" | "ends_at" | "note" | "done">) => ({
  id: b.id,
  assignmentId: b.assignment_id,
  taskId: b.task_id,
  startsAt: b.starts_at,
  endsAt: b.ends_at,
  note: b.note,
  done: b.done,
});

/** The Gradescope side of one assignment: its parts, or the card it is itself a part of. */
async function partsOf(
  session: Session,
  a: AssignmentRow,
  course: EnrolledCourse,
  state: StateRow | null,
): Promise<{ parts: ItemPart[]; partOf: ItemDetail["partOf"]; separated: boolean; group: Item[] }> {
  const none = { parts: [], partOf: null, separated: false, group: [] };
  const db = session.db;
  if (a.source === "gradescope") {
    const { row, base, group } = await gradescopePlace(session, a, course);
    if (base) return { ...none, partOf: base };
    if (group.length === 0) return { ...none, separated: isSeparated(row) };
    const states = await loadStates(session, group.map((r) => r.assignmentId));
    const due = await personalDue(session, group.map((r) => r.assignmentId));
    const now = Date.now();
    const members = group.map((r) => questionItem(r.assignment, course, r.assignmentId === a.id ? state : (states.get(r.assignmentId) ?? null), due.get(r.assignmentId) ?? null, now));
    const lead = group[0]!.assignmentId;
    const joined = joinedItem(members[0]!, members, (id) => group.find((r) => r.assignmentId === id)!.submitted);
    if (lead !== a.id) return { ...none, partOf: { id: lead, title: joined.title } };
    return { ...none, parts: joined.parts, group: members };
  }
  // Without the Gradescope plugin no row can exist, so most students skip the extra lookups.
  if (a.source !== "moodle" || a.removed_at || course.mutedSources.includes("gradescope")) return none;
  const { count } = await db.from("feeds").select("id", { count: "exact", head: true }).eq("user_id", session.userId).eq("semester", a.semester).eq("host", "www.gradescope.com");
  if (!count) return none;
  const [all, settings] = await Promise.all([gradescopeRows(session, { baseId: a.id }), loadJoinSettings(session)]);
  const rows = settings.twins ? all.filter((r) => !r.assignment.removed_at) : [];
  if (rows.length === 0) return none;
  const personal = await personalDue(session, rows.map((r) => r.assignmentId));
  return {
    ...none,
    parts: rows.map((r) => toPart({ id: r.assignmentId, title: r.assignment.title, url: r.assignment.url, dueAt: personal.get(r.assignmentId) ?? r.assignment.due_at, canonicalDueAt: r.assignment.due_at }, r.submitted)),
  };
}

async function personalDue(session: Session, ids: string[]): Promise<Map<string, string>> {
  const { data, error } = await session.db.from("user_assignment_overrides").select("assignment_id, due_at").eq("user_id", session.userId).in("assignment_id", ids);
  if (error) throw fromDbError(error);
  return new Map(data.map((o) => [o.assignment_id, o.due_at]));
}

async function loadStates(session: Session, ids: string[]): Promise<Map<string, StateRow>> {
  const { data, error } = await session.db.from("assignment_states").select("*").in("assignment_id", ids).eq("owner_user_id", session.userId).is("archived_at", null);
  if (error) throw fromDbError(error);
  return new Map(data.map((s) => [s.assignment_id as string, s]));
}

/** One question of a joined card, with what joining needs (its own planned time is added by the caller). */
function questionItem(a: AssignmentRow, course: EnrolledCourse, st: StateRow | null, personal: string | null, now: number): Item {
  return {
    kind: "assignment",
    id: a.id,
    title: a.title,
    course: courseRef(course),
    source: a.source,
    dueAt: personal ?? a.due_at,
    canonicalDueAt: a.due_at,
    extended: false,
    opensAt: a.opens_at,
    url: a.url,
    status: (st?.status ?? "not_started") as Status,
    progress: st?.progress ?? 0,
    progressSynced: false,
    successRate: null,
    version: st?.version ?? 0,
    isNew: recent(a.first_seen_at, now),
    movedAt: recent(a.due_changed_at, now) ? a.due_changed_at : null,
    removed: false,
    plannedMinutes: 0,
    estimateHours: null,
    parts: [],
  };
}

/** Throws 404 unless the user can see this assignment / owns this task. Returns the assignment row (null for a task). */
export async function assertVisible(session: Session, ref: Ref): Promise<AssignmentRow | null> {
  if (ref.kind === "task") {
    await loadTask(session, ref.id);
    return null;
  }
  const a = await loadAssignment(session, ref.id);
  if (!(await courseById(session, a.course_id))) throw notFound("Assignment");
  return a;
}

// ---------------------------------------------------------------------------
// State (status, progress, estimate) with optimistic concurrency
// ---------------------------------------------------------------------------

async function writeState(
  session: Session,
  ref: Ref,
  current: StateRow | null,
  patch: Partial<Pick<StateRow, "status" | "progress" | "notes" | "notes_version" | "manual_override" | "status_source">>,
): Promise<StateRow> {
  const db = session.db;
  if (!current) {
    const insert: Database["public"]["Tables"]["assignment_states"]["Insert"] = {
      assignment_id: ref.kind === "assignment" ? ref.id : null,
      task_id: ref.kind === "task" ? ref.id : null,
      owner_user_id: session.userId,
      updated_by: session.userId,
      version: 1,
      ...patch,
    };
    const { data, error } = await db.from("assignment_states").insert(insert).select("*").single();
    if (error?.code === "23505") throw new AppError("version_conflict");
    if (error) throw fromDbError(error);
    return data;
  }
  const { data, error } = await db
    .from("assignment_states")
    .update({ ...patch, version: current.version + 1, updated_by: session.userId, updated_at: new Date().toISOString() })
    .eq("id", current.id)
    .eq("version", current.version)
    .select("*")
    .maybeSingle();
  if (error) throw fromDbError(error);
  if (!data) throw new AppError("version_conflict");
  return data;
}

export async function patchState(session: Session, ref: Ref, patch: PatchState, ifMatch: number | null): Promise<StateResult> {
  const assignment = await assertVisible(session, ref);
  if (assignment?.source === "gradescope") {
    const course = await courseById(session, assignment.course_id);
    const group = course ? await ledGroup(session, assignment, course) : [];
    if (group.length) return patchGroupState(session, ref, group, patch, ifMatch);
  }
  const current = await loadState(session, ref);
  const synced = Boolean(assignment && isProgressSynced(assignment));
  // A synced WebWork set may still be ignored or restored; anything else comes from WebWork.
  const ignoring = patch.status === IGNORED && patch.progress === undefined;
  const restoring = current?.status === IGNORED && patch.status !== undefined && patch.status !== IGNORED && patch.progress === undefined;
  if (synced && (patch.status !== undefined || patch.progress !== undefined) && !ignoring && !restoring) {
    throw new AppError("validation_failed", "Progress of a WebWork set comes from WebWork");
  }
  // Restoring a synced set: back to the status its WebWork progress implies, progress untouched.
  if (synced && restoring && current) patch = { ...patch, status: statusForProgress(current.progress, "in_progress") };
  const currentVersion = current?.version ?? 0;
  if (ifMatch !== null && ifMatch !== currentVersion) throw new AppError("version_conflict");

  let estimateHours: number | null = null;
  if (patch.estimateHours !== undefined) estimateHours = await setEstimate(session, ref, patch.estimateHours);
  else estimateHours = await getEstimate(session, ref);

  const base = { status: (current?.status ?? "not_started") as Status, progress: current?.progress ?? 0 };
  if (patch.status === undefined && patch.progress === undefined) {
    return { ...base, version: currentVersion, coupled: [], suggestions: [], estimateHours };
  }
  const result = applyCoupling(base, { status: patch.status, progress: patch.progress });
  const row = await writeState(session, ref, current, manualState(result, current, synced));
  trackState(session, base, { status: row.status, progress: row.progress });
  return {
    status: row.status as Status,
    progress: row.progress,
    version: row.version,
    coupled: result.coupled,
    suggestions: result.suggestions,
    estimateHours,
  };
}

/** Counts a change the student (or Claude) made: statuses by name, progress in steps of 25. */
function trackState(session: Session, from: { status: string; progress: number }, to: { status: string; progress: number }): void {
  if (from.status !== to.status) track(session, "status_changed", { from: from.status, to: to.status });
  const bucket = (n: number) => Math.floor(n / 25) * 25;
  if (bucket(from.progress) !== bucket(to.progress)) track(session, "progress_changed", { bucket_from: bucket(from.progress), bucket_to: bucket(to.progress) });
}

/**
 * Changing a state a sync set (Moodle poll, GR++ submitted marker, Gradescope) means "you got it wrong":
 * the sync leaves it alone from now on.
 */
function manualState(next: { status: Status; progress: number }, current: StateRow | null, synced: boolean) {
  const overridesAuto = current?.status_source === "auto_moodle" || current?.status_source === "auto_grpp" || current?.status_source === "manual_over_auto" || (current?.status_source === "auto_extension" && !synced);
  return { status: next.status, progress: next.progress, manual_override: true, ...(overridesAuto ? { status_source: "manual_over_auto" as const } : {}) };
}

/**
 * A joined card's status goes to the questions still to hand in (all of them once everything is in).
 * Ignore and restore go to every question. The estimate belongs to the card, so to its first question.
 */
async function patchGroupState(session: Session, ref: Ref, group: GradescopeRow[], patch: PatchState, ifMatch: number | null): Promise<StateResult> {
  const states = await loadStates(session, group.map((r) => r.assignmentId));
  const members = group.map((r) => {
    const row = states.get(r.assignmentId) ?? null;
    return { id: r.assignmentId, submitted: r.submitted, row, status: (row?.status ?? "not_started") as Status, progress: row?.progress ?? 0 };
  });
  const before = groupState(members);
  const versionOf = () => members.reduce((n, m) => n + (m.row?.version ?? 0), 0);
  if (ifMatch !== null && ifMatch !== versionOf()) throw new AppError("version_conflict");
  const estimateHours = patch.estimateHours !== undefined ? await setEstimate(session, ref, patch.estimateHours) : await getEstimate(session, ref);

  if (patch.status !== undefined || patch.progress !== undefined) {
    const restoring = groupState(members).status === IGNORED && patch.status !== undefined && patch.status !== IGNORED;
    const counted = members.filter((m) => m.status !== IGNORED);
    const open = counted.filter((m) => !m.submitted);
    const targets = patch.status === IGNORED || restoring ? members : open.length ? open : counted.length ? counted : members;
    await Promise.all(
      targets.map(async (m) => {
        // Restored: each question goes back to what its own progress implies.
        const next = restoring ? { status: statusForProgress(m.progress, "in_progress"), progress: m.progress } : applyCoupling(m, { status: patch.status, progress: patch.progress });
        if (next.status === m.status && next.progress === m.progress) return;
        m.row = await writeState(session, { kind: "assignment", id: m.id }, m.row, manualState(next, m.row, false));
        m.status = m.row.status as Status;
        m.progress = m.row.progress;
      }),
    );
  }
  const joined = groupState(members);
  trackState(session, before, joined);
  return { ...joined, version: versionOf(), coupled: patch.status !== undefined && joined.status !== patch.status ? ["status"] : [], suggestions: [], estimateHours };
}

async function getEstimate(session: Session, ref: Ref): Promise<number | null> {
  if (ref.kind === "task") {
    const t = await loadTask(session, ref.id);
    return t.estimate_hours === null ? null : Number(t.estimate_hours);
  }
  const { data } = await session.db.from("personal_estimates").select("hours").eq("user_id", session.userId).eq("assignment_id", ref.id).maybeSingle();
  return data ? Number(data.hours) : null;
}

async function setEstimate(session: Session, ref: Ref, hours: number | null): Promise<number | null> {
  const db = session.db;
  const rounded = hours === null ? null : Math.round(hours * 2) / 2;
  if (ref.kind === "task") {
    const { error } = await db.from("custom_tasks").update({ estimate_hours: rounded }).eq("id", ref.id).eq("user_id", session.userId);
    if (error) throw fromDbError(error);
    return rounded;
  }
  if (rounded === null) {
    const { error } = await db.from("personal_estimates").delete().eq("user_id", session.userId).eq("assignment_id", ref.id);
    if (error) throw fromDbError(error);
    return null;
  }
  const { error } = await db
    .from("personal_estimates")
    .upsert({ user_id: session.userId, assignment_id: ref.id, hours: rounded, updated_at: new Date().toISOString() }, { onConflict: "user_id,assignment_id" });
  if (error) throw fromDbError(error);
  return rounded;
}

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------

export async function getNotes(session: Session, ref: Ref): Promise<Notes> {
  await assertVisible(session, ref);
  const state = await loadState(session, ref);
  return { doc: state?.notes ?? null, version: state?.notes_version ?? 0 };
}

export async function putNotes(session: Session, ref: Ref, doc: unknown, version: number): Promise<Notes> {
  await assertVisible(session, ref);
  const check = checkNotesDoc(doc);
  if (!check.ok) {
    throw check.reason === "too large" ? new AppError("payload_too_large", "Notes are too long") : new AppError("validation_failed", `Notes: ${check.reason}`);
  }
  const current = await loadState(session, ref);
  if ((current?.notes_version ?? 0) !== version) throw new AppError("version_conflict", "Notes changed in another tab");
  const row = await writeState(session, ref, current, { notes: doc as Json, notes_version: version + 1 });
  return { doc: row.notes, version: row.notes_version };
}

// ---------------------------------------------------------------------------
// Custom tasks
// ---------------------------------------------------------------------------

async function assertCourseEnrolled(session: Session, courseId: string | null | undefined): Promise<void> {
  if (!courseId) return;
  if (!(await courseById(session, courseId))) throw new AppError("validation_failed", "Unknown course", { fieldErrors: { courseId: ["unknown"] } });
}

export async function createTask(session: Session, body: z.infer<typeof CreateTaskBody>): Promise<Item> {
  await assertCourseEnrolled(session, body.courseId);
  const { data, error } = await session.db
    .from("custom_tasks")
    .insert({
      user_id: session.userId,
      title: body.title,
      course_id: body.courseId ?? null,
      due_at: body.dueAt ?? null,
      estimate_hours: body.estimateHours ?? null,
    })
    .select("*")
    .single();
  if (error) throw fromDbError(error, "Task");
  track(session, "task_created", { has_due: data.due_at !== null, has_course: data.course_id !== null });
  return taskItem(data, await courseById(session, data.course_id), undefined, 0, Date.now());
}

export async function patchTask(session: Session, id: string, body: z.infer<typeof PatchTaskBody>): Promise<Item> {
  await loadTask(session, id);
  if (body.courseId !== undefined) await assertCourseEnrolled(session, body.courseId);
  const update: Database["public"]["Tables"]["custom_tasks"]["Update"] = {};
  if (body.title !== undefined) update.title = body.title;
  if (body.courseId !== undefined) update.course_id = body.courseId;
  if (body.dueAt !== undefined) update.due_at = body.dueAt;
  if (body.estimateHours !== undefined) update.estimate_hours = body.estimateHours;
  const { data, error } = await session.db.from("custom_tasks").update(update).eq("id", id).eq("user_id", session.userId).select("*").single();
  if (error) throw fromDbError(error, "Task");
  const state = await loadState(session, { kind: "task", id });
  return taskItem(data, await courseById(session, data.course_id), state ?? undefined, 0, Date.now());
}

export async function deleteTask(session: Session, id: string): Promise<void> {
  await loadTask(session, id);
  const { error } = await session.db.from("custom_tasks").delete().eq("id", id).eq("user_id", session.userId);
  if (error) throw fromDbError(error, "Task");
}

/** "Keep as personal task" for an assignment that disappeared from Moodle. */
export async function keepAsTask(session: Session, assignmentId: string): Promise<Item> {
  const a = await loadAssignment(session, assignmentId);
  const personal = await session.db.from("user_assignment_overrides").select("due_at").eq("user_id", session.userId).eq("assignment_id", a.id).maybeSingle();
  return createTask(session, { title: a.title, courseId: a.course_id, dueAt: personal.data?.due_at ?? a.due_at });
}

// ---------------------------------------------------------------------------
// Suggested slots
// ---------------------------------------------------------------------------

export async function suggestSlots(session: Session, ref: Ref): Promise<SuggestedSlots> {
  const item = await getItem(session, ref);
  const now = new Date();
  const deadline = item.dueAt ? new Date(item.dueAt) : null;
  const until = deadline && deadline > now ? deadline : new Date(now.getTime() + 14 * 86_400_000);
  const semester = await resolveSemester(session);
  const [events, blocks, midterms] = await Promise.all([
    session.db
      .from("calendar_events")
      .select("starts_at, ends_at, all_day, kind")
      .eq("user_id", session.userId)
      .lt("starts_at", until.toISOString())
      .gt("ends_at", now.toISOString()),
    session.db.from("work_blocks").select("starts_at, ends_at").eq("user_id", session.userId).lt("starts_at", until.toISOString()).gt("ends_at", now.toISOString()),
    semester ? enrolledCourses(session, semester).then((courses) => midtermsInRange(session, courses, { from: now, to: until })) : null,
  ]);
  const busy = [
    ...(events.data ?? []).filter((e) => !e.all_day).map((e) => ({ start: new Date(e.starts_at), end: new Date(e.ends_at) })),
    ...(midterms ?? []).filter((m) => !m.allDay).map((m) => ({ start: m.start, end: m.end })),
    ...(blocks.data ?? []).map((b) => ({ start: new Date(b.starts_at), end: new Date(b.ends_at) })),
  ];
  const minutes = item.suggestedSessionMinutes;
  const slots = findFreeSlots({ now, deadline: deadline && deadline > now ? deadline : null, minutes, busy, bufferMinutes: 15 });
  return { minutes, slots: slots.map((s) => ({ startsAt: s.start.toISOString(), endsAt: s.end.toISOString() })) };
}
