import "server-only";
import type { Course, Enrollment, PutEnrollments } from "@/shared/contracts/courses";
import { avoidCollision } from "@/shared/domain/course-color";
import type { Session } from "../auth/session";
import type { Database } from "../db/database.types";
import { AppError, fromDbError } from "../http/errors";

type CourseRow = Pick<Database["public"]["Tables"]["courses"]["Row"], "id" | "semester" | "number" | "name_he" | "name_en" | "color_index" | "origin">;
const COURSE_COLUMNS = "id, semester, number, name_he, name_en, color_index, origin";

export function toCourse(c: CourseRow): Course {
  return {
    id: c.id,
    semester: c.semester,
    number: c.number,
    nameHe: c.name_he,
    nameEn: c.name_en,
    colorIndex: c.color_index,
    origin: c.origin === "feed" ? "feed" : "catalog",
  };
}

/** Catalog search by number prefix or name (trigram index on name_he / name_en). */
export async function searchCourses(session: Session, semester: string, q: string, limit: number): Promise<Course[]> {
  let query = session.db.from("courses").select(COURSE_COLUMNS).eq("semester", semester).order("number").limit(limit);
  const term = q.replace(/[%_,()\\]/g, " ").trim();
  if (/^\d{1,8}$/.test(term)) query = query.like("number", `${term.length > 6 ? term.slice(1, 4) + term.slice(5) : term}%`);
  else if (term) query = query.or(`name_he.ilike.%${term}%,name_en.ilike.%${term}%`);
  const { data, error } = await query;
  if (error) throw fromDbError(error, "Course");
  return data.map(toCourse);
}

export async function listEnrollments(session: Session, semester: string): Promise<Enrollment[]> {
  const { data, error } = await session.db
    .from("enrollments")
    .select(`source, color_override, hidden, courses!inner(${COURSE_COLUMNS})`)
    .eq("user_id", session.userId)
    .eq("courses.semester", semester);
  if (error) throw fromDbError(error, "Enrollment");
  return data
    .map((e) => ({
      course: toCourse(e.courses),
      source: e.source as Enrollment["source"],
      colorIndex: e.color_override ?? e.courses.color_index,
      colorOverride: e.color_override,
      hidden: e.hidden,
    }))
    .sort((a, b) => a.course.number.localeCompare(b.course.number));
}

/**
 * Makes the user's semester course list match `body.courses`: new courses are
 * added as manual enrollments (with a color that avoids the user's other
 * courses), missing ones are hidden (feeds would re-add deleted rows), listed
 * ones are shown with their color choice.
 */
export async function putEnrollments(session: Session, body: PutEnrollments): Promise<Enrollment[]> {
  const db = session.db;
  const ids = [...new Set(body.courses.map((c) => c.courseId))];
  const { data: courses, error: cErr } = ids.length
    ? await db.from("courses").select(COURSE_COLUMNS).in("id", ids).eq("semester", body.semester)
    : { data: [] as CourseRow[], error: null };
  if (cErr) throw fromDbError(cErr, "Course");
  if (courses.length !== ids.length) throw new AppError("validation_failed", "Unknown course for this semester");

  const current = await listEnrollments(session, body.semester);
  const currentIds = new Set(current.map((e) => e.course.id));
  const used = current.filter((e) => !e.hidden && ids.includes(e.course.id)).map((e) => e.colorIndex);

  const toInsert = body.courses.filter((c) => !currentIds.has(c.courseId));
  if (toInsert.length) {
    const rows = toInsert.map((c) => {
      const course = courses.find((x) => x.id === c.courseId)!;
      const color = c.colorOverride ?? avoidCollision(course.color_index, used);
      used.push(color);
      return {
        user_id: session.userId,
        course_id: c.courseId,
        source: "manual",
        hidden: c.hidden ?? false,
        color_override: color === course.color_index ? null : color,
      };
    });
    const { error } = await db.from("enrollments").insert(rows);
    if (error) throw fromDbError(error, "Enrollment");
  }

  for (const c of body.courses.filter((x) => currentIds.has(x.courseId))) {
    const update: Database["public"]["Tables"]["enrollments"]["Update"] = { hidden: c.hidden ?? false };
    if (c.colorOverride !== undefined) update.color_override = c.colorOverride;
    const { error } = await db.from("enrollments").update(update).eq("user_id", session.userId).eq("course_id", c.courseId);
    if (error) throw fromDbError(error, "Enrollment");
  }

  const removed = current.filter((e) => !ids.includes(e.course.id) && !e.hidden).map((e) => e.course.id);
  if (removed.length) {
    const { error } = await db.from("enrollments").update({ hidden: true }).eq("user_id", session.userId).in("course_id", removed);
    if (error) throw fromDbError(error, "Enrollment");
  }
  return listEnrollments(session, body.semester);
}
