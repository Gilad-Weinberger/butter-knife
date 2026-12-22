import { z } from "zod";
import { SEMESTER_CODE_RE } from "../domain/semester";
import { IsoDateTime } from "./common";

/**
 * Gradescope through the companion extension (docs/adr/0004):
 * 1. The extension reads the student's course list from gradescope.com in their own browser.
 * 2. POST /api/v1/gradescope/courses: the server says which courses to read, and which ones it
 *    can't match to a Technion course (the student picks once: prefs.gradescopeCourses).
 * 3. The extension reads those course pages.
 * 4. POST /api/v1/gradescope/import: titles, dates and submitted or not. No grades.
 */

/** Course pages read in one sync, at most. */
export const GRADESCOPE_MAX_COURSES = 12;

export const GradescopeIdSchema = z.string().regex(/^\d{1,12}$/);
const Semester = z.string().regex(SEMESTER_CODE_RE);

export const GradescopeCourseSchema = z.object({
  id: GradescopeIdSchema,
  shortName: z.string().max(200),
  fullName: z.string().max(300),
  /** The heading Gradescope lists it under, e.g. "Fall 2026". */
  term: z.string().max(60).nullable(),
});
export type GradescopeCourse = z.infer<typeof GradescopeCourseSchema>;

export const GradescopeCoursesBody = z
  .object({
    semester: Semester,
    /** True when the student asks to connect; otherwise nothing happens unless it is connected. */
    connect: z.boolean().optional(),
    courses: z.array(GradescopeCourseSchema).max(200),
  })
  .strict();
export type GradescopeCoursesInput = z.infer<typeof GradescopeCoursesBody>;

export const GradescopeAskSchema = z.object({
  id: GradescopeIdSchema,
  name: z.string(),
  term: z.string().nullable(),
  /** Its term is another semester's: shown apart, since it is probably an old course. */
  otherTerm: z.boolean(),
});
export type GradescopeAsk = z.infer<typeof GradescopeAskSchema>;

export const GradescopeCoursesSchema = z.object({
  connected: z.boolean(),
  /** Courses to read now. */
  read: z.array(z.object({ id: GradescopeIdSchema, courseNumber: z.string() })),
  /** Courses the student has to match (or say "don't import"). */
  ask: z.array(GradescopeAskSchema),
});
export type GradescopeCourses = z.infer<typeof GradescopeCoursesSchema>;

export const GradescopeAssignmentSchema = z.object({
  id: GradescopeIdSchema,
  title: z.string().trim().min(1).max(300),
  opensAt: IsoDateTime.nullable(),
  dueAt: IsoDateTime,
  submitted: z.boolean(),
});
export type GradescopeAssignment = z.infer<typeof GradescopeAssignmentSchema>;

export const GradescopeImportBody = z
  .object({
    semester: Semester,
    courses: z
      .array(
        GradescopeCourseSchema.extend({
          assignments: z.array(GradescopeAssignmentSchema).max(200),
        }),
      )
      .max(GRADESCOPE_MAX_COURSES),
  })
  .strict();
export type GradescopeImport = z.infer<typeof GradescopeImportBody>;

export const GradescopeImportResultSchema = z.object({ assignments: z.number().int(), courses: z.number().int() });
export type GradescopeImportResult = z.infer<typeof GradescopeImportResultSchema>;

/** Gradescope course id → Technion course number, or null for "don't import". */
export const GradescopeChoicesSchema = z.record(GradescopeIdSchema, z.string().regex(/^\d{6}$/).nullable()).refine((r) => Object.keys(r).length <= 100, "too many courses");
export type GradescopeChoices = z.infer<typeof GradescopeChoicesSchema>;

/** PUT /api/v1/assignments/{id}/part-of: attach a Gradescope assignment to a Moodle one, separate it (null), or match it automatically again ("auto"). */
export const PartOfBody = z.object({ baseId: z.union([z.uuid(), z.literal("auto")]).nullable() }).strict();
export type PartOf = z.infer<typeof PartOfBody>;
