import { z } from "zod";
import { SEMESTER_CODE_RE } from "../domain/semester";

/**
 * WebWork through the companion extension (docs/adr/0004):
 * 1. GET /api/v1/webwork/tools: the LTI activities in the student's Moodle courses, read with
 *    their Moodle web-service token (the server never opens them).
 * 2. The extension opens each one with the student's signed-in browser and reads WebWork's set list.
 * 3. POST /api/v1/webwork/import: the page sends the sets; the server stores them as assignments.
 */

export const WebworkToolsQuery = z.object({ semester: z.string().regex(SEMESTER_CODE_RE).optional() }).strict();

export const WebworkToolSchema = z.object({
  /** https://moodleNN.technion.ac.il/mod/lti/launch.php?id={course module} */
  launchUrl: z.url(),
  courseNumber: z.string().nullable(),
  courseName: z.string(),
  name: z.string(),
});
export type WebworkTool = z.infer<typeof WebworkToolSchema>;

export const WebworkToolsSchema = z.object({
  semester: z.string(),
  /** False when Moodle isn't connected with submitted tracking (no token to read activities with). */
  connected: z.boolean(),
  tools: z.array(WebworkToolSchema),
});
export type WebworkTools = z.infer<typeof WebworkToolsSchema>;

/** Wall-clock time as WebWork shows it, in Israel time: "2026-12-22T23:59". */
const LocalDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);

export const WebworkSetSchema = z.object({
  name: z.string().trim().min(1).max(200),
  opensLocal: LocalDateTime.nullable(),
  dueLocal: LocalDateTime,
  /** Share of the set's problems (by weight) attempted, 0-100, from the set's page; null when unread. Absent before extension 0.4.0. */
  progress: z.number().int().min(0).max(100).nullable().optional(),
  /** The student's score on the set (weighted average of its problems' status %), 0-100; null when unread. Absent before extension 0.5.0. */
  successRate: z.number().int().min(0).max(100).nullable().optional(),
});
export type WebworkSet = z.infer<typeof WebworkSetSchema>;

export const WebworkImportBody = z
  .object({
    semester: z.string().regex(SEMESTER_CODE_RE),
    courses: z
      .array(
        z.object({
          courseNumber: z.string().regex(/^\d{6}$/),
          courseName: z.string().max(200),
          /** The Moodle LTI launch link the sets were read from: each set links there (it opens WebWork signed in). Absent before extension 0.6.0. */
          launchUrl: z.url().max(1000).optional(),
          sets: z.array(WebworkSetSchema).max(200),
        }),
      )
      .max(30),
  })
  .strict();
export type WebworkImport = z.infer<typeof WebworkImportBody>;

export const WebworkImportResultSchema = z.object({ sets: z.number().int(), courses: z.number().int() });
export type WebworkImportResult = z.infer<typeof WebworkImportResultSchema>;
