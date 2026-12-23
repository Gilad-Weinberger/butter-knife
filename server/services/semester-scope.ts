import "server-only";
import { midtermEvents, type MidtermEvent } from "@/shared/domain/course-exams";
import { pickCurrentSemester, preferredSemester } from "@/shared/domain/semester";
import { effectiveMuted } from "@/shared/domain/source-choice";
import { todayInJerusalem } from "@/shared/domain/time";
import type { Session } from "../auth/session";
import { fromDbError } from "../http/errors";

/**
 * The semester a request is about: explicit, else the profile's choice, else the current one (FR-SEM).
 * There is no semester picker in the app, so a profile choice that has ended gives way to the
 * current semester once a newer one exists: nobody is left stranded on last semester.
 */
export async function resolveSemester(session: Session, explicit?: string): Promise<string | null> {
  if (explicit) return explicit;
  const [{ data: profile }, { data, error }] = await Promise.all([
    session.db.from("profiles").select("current_semester").eq("id", session.userId).maybeSingle(),
    session.db.from("semesters").select("code, starts_on, ends_on"),
  ]);
  if (error) throw fromDbError(error, "Semester");
  const today = todayInJerusalem();
  const current = pickCurrentSemester(data.map((s) => ({ code: s.code, startsOn: s.starts_on, endsOn: s.ends_on })), today)?.code ?? null;
  const chosen = profile?.current_semester ? data.find((s) => s.code === profile.current_semester) : undefined;
  return preferredSemester(chosen ? { code: chosen.code, endsOn: chosen.ends_on } : null, current, today);
}

export interface EnrolledCourse {
  id: string;
  number: string;
  nameHe: string;
  nameEn: string | null;
  colorIndex: number;
  hidden: boolean;
  /** Assignment sources not shown for this course (turned off, or GR++ where the course does not use it). */
  mutedSources: string[];
}

/** The user's courses in a semester, with their effective color. */
export async function enrolledCourses(session: Session, semester: string, includeHidden = false): Promise<EnrolledCourse[]> {
  const { data, error } = await session.db
    .from("enrollments")
    .select("hidden, color_override, muted_sources, courses!inner(id, number, name_he, name_en, color_index, semester)")
    .eq("user_id", session.userId)
    .eq("courses.semester", semester);
  if (error) throw fromDbError(error, "Enrollment");
  return data
    .filter((e) => includeHidden || !e.hidden)
    .map((e) => ({
      id: e.courses.id,
      number: e.courses.number,
      nameHe: e.courses.name_he,
      nameEn: e.courses.name_en,
      colorIndex: e.color_override ?? e.courses.color_index,
      hidden: e.hidden,
      mutedSources: effectiveMuted(e.courses, e.muted_sources),
    }));
}

/** Midterms (catalog data) of the given enrolled courses in a range; null when they can't be read. */
export async function midtermsInRange(session: Session, courses: readonly EnrolledCourse[], range: { from: Date; to: Date }): Promise<MidtermEvent[] | null> {
  const ids = courses.filter((c) => !c.hidden).map((c) => c.id);
  if (!ids.length) return [];
  const { data, error } = await session.db.from("courses").select("id, midterms").in("id", ids);
  return error ? null : midtermEvents(courses, data, range);
}
