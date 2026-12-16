import "server-only";
import type { Semester, SemestersData } from "@/shared/contracts/semesters";
import { isPastSemester, pickCurrentSemester } from "@/shared/domain/semester";
import { todayInJerusalem } from "@/shared/domain/time";
import type { Db } from "../db/user-client";
import { fromDbError } from "../http/errors";

export async function listSemesters(db: Db): Promise<SemestersData> {
  const { data, error } = await db
    .from("semesters")
    .select("code, name_he, name_en, starts_on, ends_on, moodle_host")
    .order("code", { ascending: false });
  if (error) throw fromDbError(error, "Semester");
  const today = todayInJerusalem();
  const semesters: Semester[] = data.map((s) => ({
    code: s.code,
    nameHe: s.name_he,
    nameEn: s.name_en,
    startsOn: s.starts_on,
    endsOn: s.ends_on,
    moodleHost: s.moodle_host,
    isPast: isPastSemester({ code: s.code, startsOn: s.starts_on, endsOn: s.ends_on }, today),
  }));
  return { semesters, current: pickCurrentSemester(semesters, today)?.code ?? null };
}

export async function semesterExists(db: Db, code: string): Promise<boolean> {
  const { data, error } = await db.from("semesters").select("code").eq("code", code).maybeSingle();
  if (error) throw fromDbError(error, "Semester");
  return data !== null;
}
