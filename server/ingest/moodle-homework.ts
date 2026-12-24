import "server-only";
import type { CourseItem } from "@/shared/domain/moodle-files";
import { wsCall, type WsContext } from "./moodle-ws";

/** Reading one assignment from the student's Moodle: its rules, their submission, and the course's files. Nothing is stored. */

export interface Activity {
  module: string;
  instance: number;
  courseId: number;
}

/** The activities behind calendar events, by event id. Events that are gone are missing. */
export async function findActivities(ctx: WsContext, eventIds: readonly string[]): Promise<Map<string, Activity>> {
  const ids = eventIds.filter((id) => /^\d{1,15}$/.test(id));
  if (ids.length === 0) return new Map();
  const { events } = await wsCall<{ events?: Array<{ id?: number; modulename?: string | null; instance?: number | null; courseid?: number | null }> }>(ctx, "core_calendar_get_calendar_events", {
    events: { eventids: ids.map(Number) },
    options: { userevents: false, siteevents: false, ignorehidden: true },
  });
  // Moodle may add other events to the answer: only the ones asked for count.
  const wanted = new Set(ids);
  return new Map(
    (events ?? []).flatMap((e): Array<[string, Activity]> =>
      wanted.has(String(e.id)) && e.modulename && e.instance && e.courseid ? [[String(e.id), { module: e.modulename, instance: e.instance, courseId: e.courseid }]] : [],
    ),
  );
}
export const findActivity = async (ctx: WsContext, eventId: string): Promise<Activity | null> => (await findActivities(ctx, [eventId])).get(eventId) ?? null;

export interface MoodleFile {
  name: string;
  size: number;
  /** Without its query: nothing in it is needed, and it could carry a key. */
  url: string;
}
interface RawFile {
  type?: string;
  filename?: string | null;
  filepath?: string | null;
  filesize?: number | null;
  fileurl?: string | null;
}
const toFiles = (raw: RawFile[] | undefined): MoodleFile[] =>
  (raw ?? []).flatMap((f) =>
    f.filename && f.fileurl && (f.type === undefined || f.type === "file") ? [{ name: f.filename, size: f.filesize ?? 0, url: f.fileurl.split(/[?#]/)[0]! }] : [],
  );

export interface Assign {
  id: number;
  cmid: number;
  dueAt: number;
  cutoffAt: number;
  opensAt: number;
  /** Saving makes a draft; handing in is a second step. */
  drafts: boolean;
  statementRequired: boolean;
  statement: string | null;
  /** What Moodle takes besides files, such as typed text. Comments don't count. */
  otherTypes: boolean;
  takesFiles: boolean;
  maxFiles: number;
  /** 0: the course's own limit, which Moodle doesn't tell. */
  maxBytes: number;
  /** As the course staff set it: ".pdf,.zip" or group names. */
  fileTypes: string;
  attached: MoodleFile[];
}

interface RawAssign {
  id: number;
  cmid: number;
  duedate?: number;
  cutoffdate?: number;
  allowsubmissionsfromdate?: number;
  submissiondrafts?: number;
  requiresubmissionstatement?: number;
  submissionstatement?: string | null;
  configs?: Array<{ plugin?: string; subtype?: string; name?: string; value?: string }>;
  introattachments?: RawFile[];
  introfiles?: RawFile[];
}

/** The assignments of these courses, by id. */
export async function readAssigns(ctx: WsContext, courseIds: readonly number[]): Promise<Map<number, Assign>> {
  const res = await wsCall<{ courses?: Array<{ assignments?: RawAssign[] }> }>(ctx, "mod_assign_get_assignments", { courseids: courseIds });
  return new Map((res.courses ?? []).flatMap((c) => c.assignments ?? []).map((a) => [a.id, toAssign(a)]));
}
export const readAssign = async (ctx: WsContext, activity: Activity): Promise<Assign | null> => (await readAssigns(ctx, [activity.courseId])).get(activity.instance) ?? null;

function toAssign(a: RawAssign): Assign {
  const configs = (a.configs ?? []).filter((c) => c.subtype === "assignsubmission");
  const value = (name: string) => configs.find((c) => c.plugin === "file" && c.name === name)?.value ?? "";
  const enabled = configs.filter((c) => c.name === "enabled" && c.value === "1").map((c) => c.plugin);
  return {
    id: a.id,
    cmid: a.cmid,
    dueAt: a.duedate ?? 0,
    cutoffAt: a.cutoffdate ?? 0,
    opensAt: a.allowsubmissionsfromdate ?? 0,
    drafts: Boolean(a.submissiondrafts),
    statementRequired: Boolean(a.requiresubmissionstatement),
    statement: plainText(a.submissionstatement ?? ""),
    otherTypes: enabled.some((p) => p !== "file" && p !== "comments"),
    takesFiles: enabled.includes("file"),
    maxFiles: Math.max(1, Number(value("maxfilesubmissions")) || 1),
    maxBytes: Number(value("maxsubmissionsizebytes")) || 0,
    fileTypes: value("filetypeslist"),
    // Pictures inside the text are files too, and aren't what a student looks for.
    attached: [...toFiles(a.introattachments), ...toFiles(a.introfiles).filter((f) => !/\.(png|jpe?g|gif|svg|webp)$/i.test(f.name))],
  };
}

const ENTITY: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };
/** Shown as text only, never as HTML. */
export function plainText(html: string): string | null {
  const text = html
    .replace(/<(br|\/p|\/div|\/li)\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e: string) => ENTITY[e]!)
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
  return text ? text.slice(0, 3000) : null;
}

export interface Submission {
  /** "new", "draft", "submitted" or "reopened"; null when there is none. */
  status: string | null;
  modified: number;
  files: Array<{ name: string; size: number }>;
  team: boolean;
  /** Moodle lets this student change their submission now. */
  canEdit: boolean;
  extendedTo: number;
}

interface RawSubmission {
  status?: string;
  timemodified?: number;
  plugins?: Array<{ type?: string; fileareas?: Array<{ area?: string; files?: RawFile[] }> }>;
}

export async function readSubmission(ctx: WsContext, assignId: number): Promise<Submission> {
  const res = await wsCall<{
    lastattempt?: { submission?: RawSubmission; teamsubmission?: RawSubmission; submissionsenabled?: boolean; locked?: boolean; canedit?: boolean; cansubmit?: boolean; extensionduedate?: number | null };
  }>(ctx, "mod_assign_get_submission_status", { assignid: assignId });
  const last = res.lastattempt;
  const s = last?.teamsubmission ?? last?.submission;
  const files = s?.plugins?.find((p) => p.type === "file")?.fileareas?.flatMap((a) => a.files ?? []) ?? [];
  return {
    status: s?.status ?? null,
    modified: s?.timemodified ?? 0,
    files: files.flatMap((f) => (f.filename ? [{ name: f.filename, size: f.filesize ?? 0 }] : [])),
    team: Boolean(last?.teamsubmission),
    canEdit: Boolean(last && last.submissionsenabled !== false && !last.locked && (last.canedit || last.cansubmit)),
    extendedTo: last?.extensionduedate ?? 0,
  };
}

interface RawModule {
  id: number;
  name?: string;
  modname?: string;
  instance?: number;
  uservisible?: boolean;
  contents?: RawFile[];
}
type RawSection = { id: number; name?: string; modules?: RawModule[] };

/** The course page in its own order. Without what's inside the items: a big course would pass our size limit. */
export async function courseItems(ctx: WsContext, courseId: number): Promise<CourseItem[]> {
  const sections = await wsCall<RawSection[]>(ctx, "core_course_get_contents", { courseid: courseId, options: [{ name: "excludecontents", value: 1 }] });
  let at = 0;
  return (Array.isArray(sections) ? sections : []).flatMap((s) =>
    (s.modules ?? []).map(
      (m): CourseItem => ({
        id: m.id,
        name: plainText(m.name ?? "") ?? "",
        module: m.modname ?? "",
        instance: m.instance ?? 0,
        sectionId: s.id,
        section: plainText(s.name ?? "") ?? "",
        position: at++,
        visible: m.uservisible !== false,
      }),
    ),
  );
}

/** The files inside one item of the course page: a file or a folder. */
export async function itemFiles(ctx: WsContext, courseId: number, itemId: number): Promise<MoodleFile[]> {
  const sections = await wsCall<RawSection[]>(ctx, "core_course_get_contents", { courseid: courseId, options: [{ name: "cmid", value: itemId }] });
  const item = (Array.isArray(sections) ? sections : []).flatMap((s) => s.modules ?? []).find((m) => m.id === itemId);
  return item && item.uservisible !== false ? toFiles(item.contents) : [];
}
