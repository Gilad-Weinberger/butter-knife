import { z } from "zod";

export const SemesterSchema = z.object({
  code: z.string(),
  nameHe: z.string(),
  nameEn: z.string(),
  startsOn: z.string(),
  endsOn: z.string(),
  moodleHost: z.string(),
  isPast: z.boolean(),
});
export type Semester = z.infer<typeof SemesterSchema>;

export const SemestersResponse = z.object({
  semesters: z.array(SemesterSchema),
  current: z.string().nullable(),
});
export type SemestersData = z.infer<typeof SemestersResponse>;
