import "server-only";
import { z } from "zod";
import { sapToDisplay } from "@/shared/domain/course-number";
import { buildMidterms, type Midterm } from "@/shared/domain/course-exams";
import { buildStaffMap, type StaffMap } from "@/shared/domain/course-staff";
import { fromSap, moodleHostFor, semesterNames } from "@/shared/domain/semester";
import { adminDb } from "../db/admin";
import { AppError } from "../http/errors";
import type { Logger } from "../observability/logger";

/**
 * Imports semesters and the course catalog (plan C9, C10) from the public data
 * CheeseFork itself uses:
 *  - technion-sap-info-fetcher: last_semesters.json + courses_{YYYY}_{200|201|202}.json
 *  - technion-calendar-events: latest.json (first teaching day)
 * Idempotent: semesters and courses are upserted; colors and user data are untouched.
 */
const SAP_BASE = "https://raw.githubusercontent.com/michael-maltsev/technion-sap-info-fetcher/gh-pages";
const CAL_URL = "https://raw.githubusercontent.com/michael-maltsev/technion-calendar-events/gh-pages/latest.json";
const USER_AGENT = "Cheesefork++ catalog importer";

const LastSemesters = z.array(
  z.object({ year: z.number().int(), semester: z.number().int(), start: z.iso.date(), end: z.iso.date() }),
);
const CalendarDates = z.record(
  z.string(),
  z.object({ startDate: z.iso.date().nullable(), endDate: z.iso.date().nullable() }).loose(),
);
const SapCourse = z.object({
  general: z
    .object({
      "מספר מקצוע": z.string(),
      "שם מקצוע": z.string(),
      "פקולטה": z.string().optional(),
      "נקודות": z.union([z.string(), z.number()]).optional(),
    })
    .loose(),
  schedule: z.array(z.unknown()).optional().catch([]),
});
// One schedule row; a malformed row is skipped on its own.
const SapLesson = z
  .object({
    "סוג": z.string(),
    "מס.": z.union([z.string(), z.number()]),
    "מרצה/מתרגל": z.string().nullish(),
  })
  .loose();
const SapCourses = z.array(z.unknown());

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(30_000), cache: "no-store" });
  if (!res.ok) throw new AppError("upstream_error", `Catalog source returned ${res.status}`);
  return res.json();
}

export interface CatalogResult {
  semesters: string[];
  courses: number;
  skipped: number;
}

export async function importCatalog(log: Logger, limit = 3): Promise<CatalogResult> {
  const [lastRaw, calRaw] = await Promise.all([getJson(`${SAP_BASE}/last_semesters.json`), getJson(CAL_URL).catch(() => ({}))]);
  const last = LastSemesters.parse(lastRaw).slice(0, limit);
  const cal = CalendarDates.safeParse(calRaw);
  const db = adminDb();
  const version = new Date().toISOString();
  const result: CatalogResult = { semesters: [], courses: 0, skipped: 0 };

  for (const s of last) {
    const code = fromSap(s.year, s.semester);
    const names = code ? semesterNames(code) : null;
    const host = code ? moodleHostFor(code) : null;
    if (!code || !names || !host) {
      log.warn("catalog.unknown_semester", { year: s.year, semester: s.semester });
      continue;
    }
    // Starts on the first teaching day (calendar-events), ends at the SAP semester
    // end, which includes the exam period: during exams it is still "current".
    const dates = cal.success ? cal.data[code] : undefined;
    const starts = dates?.startDate ?? s.start;
    const ends = s.end > starts ? s.end : (dates?.endDate ?? s.end);

    const { error: semErr } = await db.from("semesters").upsert(
      { code, name_he: names.he, name_en: names.en, starts_on: starts, ends_on: ends, moodle_host: host, catalog_version: version, updated_at: version },
      { onConflict: "code" },
    );
    if (semErr) throw new AppError("internal", `semester upsert failed: ${semErr.code}`);

    const raw = SapCourses.parse(await getJson(`${SAP_BASE}/courses_${s.year}_${s.semester}.json`));
    const rows: {
      semester: string;
      number: string;
      sap_number: string;
      name_he: string;
      faculty: string | null;
      credits: number | null;
      staff: StaffMap;
      midterms: Midterm[];
      origin: "catalog";
    }[] = [];
    const seen = new Set<string>();
    for (const item of raw) {
      const parsed = SapCourse.safeParse(item);
      if (!parsed.success) {
        result.skipped++;
        continue;
      }
      const g = parsed.data.general;
      const sap = g["מספר מקצוע"].trim();
      const number = sapToDisplay(sap);
      if (!number || seen.has(number)) {
        result.skipped++;
        continue;
      }
      seen.add(number);
      const credits = Number(g["נקודות"]);
      rows.push({
        semester: code,
        number,
        sap_number: sap,
        name_he: g["שם מקצוע"].trim(),
        faculty: g["פקולטה"]?.trim() || null,
        credits: Number.isFinite(credits) && credits >= 0 && credits < 100 ? credits : null,
        staff: buildStaffMap(
          (parsed.data.schedule ?? []).flatMap((raw) => {
            const r = SapLesson.safeParse(raw);
            return r.success ? [{ type: r.data["סוג"], number: r.data["מס."], staff: r.data["מרצה/מתרגל"] ?? "" }] : [];
          }),
        ),
        midterms: buildMidterms(g),
        origin: "catalog",
      });
    }

    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500);
      // color_index is omitted: the trigger fills it on insert and keeps it on update.
      const { error } = await db.from("courses").upsert(chunk as never, { onConflict: "semester,number" });
      if (error) throw new AppError("internal", `course upsert failed: ${error.code}`);
    }
    result.semesters.push(code);
    result.courses += rows.length;
    log.info("catalog.semester_imported", { code, courses: rows.length });
  }
  return result;
}
