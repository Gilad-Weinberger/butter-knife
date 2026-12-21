import "server-only";
import type { CalendarItem, CALENDAR_LAYERS } from "@/shared/contracts/planning";
import { staffFor } from "@/shared/domain/course-staff";
import { toJerusalemDate } from "@/shared/domain/time";
import type { Session } from "../auth/session";
import { AppError } from "../http/errors";
import { listItems } from "./planning.service";
import { enrolledCourses, resolveSemester } from "./semester-scope";

type Layer = (typeof CALENDAR_LAYERS)[number];
const MAX_RANGE_DAYS = 62;

/**
 * GET /api/v1/calendar: every layer for a date range. A failing layer is left
 * out and named in meta.partial instead of failing the whole response (PRD §5.4).
 */
export async function getCalendar(
  session: Session,
  range: { from: string; to: string; layers: Layer[] },
): Promise<{ items: CalendarItem[]; partial: string[] }> {
  const from = new Date(range.from);
  const to = new Date(range.to);
  if (!(to > from) || to.getTime() - from.getTime() > MAX_RANGE_DAYS * 86_400_000) {
    throw new AppError("validation_failed", "Range must be positive and at most 62 days");
  }
  const want = new Set(range.layers);
  const semester = await resolveSemester(session);
  const courses = semester ? await enrolledCourses(session, semester, true) : [];
  const color = new Map(courses.map((c) => [c.id, c]));
  const items: CalendarItem[] = [];
  const partial: string[] = [];

  const eventLayers = (["lesson", "exam", "course_event", "external"] as const).filter((l) => want.has(l));
  const tasks: Array<Promise<void>> = [];

  if (eventLayers.length) {
    tasks.push(
      (async () => {
        const { data, error } = await session.db
          .from("calendar_events")
          .select("id, kind, title, location, starts_at, ends_at, all_day, course_id, meta")
          .eq("user_id", session.userId)
          .in("kind", eventLayers)
          .lt("starts_at", to.toISOString())
          .gte("ends_at", from.toISOString())
          .limit(2000);
        if (error) return void partial.push(...eventLayers);
        const staff = await staffByCourse(
          session,
          data.filter((e) => e.kind === "lesson" && e.course_id).map((e) => e.course_id as string),
        );
        for (const e of data) {
          const c = e.course_id ? color.get(e.course_id) : undefined;
          if (c?.hidden) continue;
          const meta = (e.meta ?? {}) as Record<string, unknown>;
          items.push({
            id: `ev:${e.id}`,
            layer: e.kind as Layer,
            title: e.title,
            start: e.all_day ? toJerusalemDate(new Date(e.starts_at)) : e.starts_at,
            end: e.all_day ? toJerusalemDate(new Date(e.ends_at)) : e.ends_at,
            allDay: e.all_day,
            colorIndex: c?.colorIndex ?? null,
            courseId: e.course_id,
            refKind: null,
            refId: null,
            location: e.location,
            status: null,
            done: null,
            afterDeadline: false,
            label: typeof meta.label === "string" ? meta.label : null,
            staff: e.kind === "lesson" && e.course_id ? staffFor(staff.get(e.course_id), typeof meta.label === "string" ? meta.label : null) : null,
          });
        }
      })(),
    );
  }

  let dueById = new Map<string, string | null>();
  if (want.has("deadline") || want.has("block")) {
    tasks.push(
      (async () => {
        try {
          const { items: all } = await listItems(session, semester ?? undefined);
          dueById = new Map(all.map((i) => [i.id, i.dueAt]));
          if (!want.has("deadline")) return;
          for (const i of all) {
            // Ignored items stay off the calendar entirely.
            if (!i.dueAt || i.removed || i.status === "ignored") continue;
            const due = new Date(i.dueAt);
            if (due < from || due > to) continue;
            items.push({
              id: `due:${i.id}`,
              layer: "deadline",
              title: i.title,
              start: i.dueAt,
              end: i.dueAt,
              allDay: false,
              colorIndex: i.course?.colorIndex ?? null,
              courseId: i.course?.id ?? null,
              refKind: i.kind,
              refId: i.id,
              location: null,
              status: i.status,
              done: i.status === "submitted",
              afterDeadline: false,
              label: null,
              staff: null,
            });
          }
        } catch {
          partial.push("deadline");
        }
      })(),
    );
  }
  await Promise.all(tasks);

  if (want.has("block")) {
    const { data, error } = await session.db
      .from("work_blocks")
      .select("id, assignment_id, task_id, starts_at, ends_at, note, done")
      .eq("user_id", session.userId)
      .lt("starts_at", to.toISOString())
      .gt("ends_at", from.toISOString());
    if (error) partial.push("block");
    else {
      const titles = new Map<string, { title: string; colorIndex: number | null; courseId: string | null; status: CalendarItem["status"] }>();
      for (const i of items) if (i.layer === "deadline" && i.refId) titles.set(i.refId, { title: i.title, colorIndex: i.colorIndex, courseId: i.courseId, status: i.status });
      const missing = data.map((b) => (b.assignment_id ?? b.task_id) as string).filter((id) => !titles.has(id));
      if (missing.length) {
        const { items: all } = await listItems(session, semester ?? undefined);
        for (const i of all) titles.set(i.id, { title: i.title, colorIndex: i.course?.colorIndex ?? null, courseId: i.course?.id ?? null, status: i.status });
      }
      for (const b of data) {
        const refId = (b.assignment_id ?? b.task_id) as string;
        const ref = titles.get(refId);
        if (!ref || ref.status === "ignored") continue; // a hidden course, another semester, or ignored
        const due = dueById.get(refId);
        items.push({
          id: `blk:${b.id}`,
          layer: "block",
          title: ref.title,
          start: b.starts_at,
          end: b.ends_at,
          allDay: false,
          colorIndex: ref.colorIndex,
          courseId: ref.courseId,
          refKind: b.assignment_id ? "assignment" : "task",
          refId,
          location: null,
          status: ref.status,
          done: b.done,
          afterDeadline: Boolean(due && new Date(b.ends_at) > new Date(due)),
          label: b.note,
          staff: null,
        });
      }
    }
  }
  return { items, partial };
}

/** Each course's lesson → staff map (catalog data). Best effort: no staff is not an error. */
async function staffByCourse(session: Session, courseIds: string[]): Promise<Map<string, unknown>> {
  const ids = [...new Set(courseIds)];
  if (!ids.length) return new Map();
  const { data, error } = await session.db.from("courses").select("id, staff").in("id", ids);
  if (error) return new Map();
  return new Map(data.map((c) => [c.id, c.staff]));
}
