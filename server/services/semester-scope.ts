import "server-only";
import { pickCurrentSemester } from "@/shared/domain/semester";
import { todayInJerusalem } from "@/shared/domain/time";
import type { Session } from "../auth/session";
import { fromDbError } from "../http/errors";

/** The semester a request is about: explicit, else the profile's choice, else the current one (FR-SEM). */
export async function resolveSemester(session: Session, explicit?: string): Promise<string | null> {
  if (explicit) return explicit;
  const { data: profile } = await session.db.from("profiles").select("current_semester").eq("id", session.userId).maybeSingle();
  if (profile?.current_semester) return profile.current_semester;
  const { data, error } = await session.db.from("semesters").select("code, starts_on, ends_on");
  if (error) throw fromDbError(error, "Semester");
  return pickCurrentSemester(data.map((s) => ({ code: s.code, startsOn: s.starts_on, endsOn: s.ends_on })), todayInJerusalem())?.code ?? null;
}

export interface EnrolledCourse {
  id: string;
  number: string;
  nameHe: string;
  nameEn: string | null;
  colorIndex: number;
  hidden: boolean;
}

/** The user's courses in a semester, with their effective color. */
export async function enrolledCourses(session: Session, semester: string, includeHidden = false): Promise<EnrolledCourse[]> {
  const { data, error } = await session.db
    .from("enrollments")
    .select("hidden, color_override, courses!inner(id, number, name_he, name_en, color_index, semester)")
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
    }));
}
