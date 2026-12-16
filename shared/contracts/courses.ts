import { z } from "zod";
import { SEMESTER_CODE_RE } from "../domain/semester";

export const CourseSchema = z.object({
  id: z.uuid(),
  semester: z.string(),
  number: z.string(),
  nameHe: z.string(),
  nameEn: z.string().nullable(),
  colorIndex: z.number().int(),
  origin: z.enum(["catalog", "feed"]),
});
export type Course = z.infer<typeof CourseSchema>;

export const CourseSearchQuery = z.object({
  semester: z.string().regex(SEMESTER_CODE_RE),
  q: z.string().trim().max(80).default(""),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const EnrollmentSchema = z.object({
  course: CourseSchema,
  source: z.enum(["moodle", "cheesefork", "grpp", "manual"]),
  colorIndex: z.number().int(),
  colorOverride: z.number().int().nullable(),
  hidden: z.boolean(),
});
export type Enrollment = z.infer<typeof EnrollmentSchema>;

export const EnrollmentsQuery = z.object({ semester: z.string().regex(SEMESTER_CODE_RE) });

/** Replaces the user's course list for one semester (onboarding "confirm courses", settings). */
export const PutEnrollmentsBody = z
  .object({
    semester: z.string().regex(SEMESTER_CODE_RE),
    courses: z
      .array(
        z.object({
          courseId: z.uuid(),
          hidden: z.boolean().optional(),
          colorOverride: z.number().int().min(0).max(11).nullable().optional(),
        }),
      )
      .max(30),
  })
  .strict();
export type PutEnrollments = z.infer<typeof PutEnrollmentsBody>;
