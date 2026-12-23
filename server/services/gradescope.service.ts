import "server-only";
import { GRADESCOPE_MAX_COURSES, type GradescopeCourses, type GradescopeCoursesInput, type GradescopeImport, type GradescopeImportResult } from "@/shared/contracts/gradescope";
import type { ItemDetail } from "@/shared/contracts/planning";
import { matchCourses } from "@/shared/domain/gradescope-match";
import { GRADESCOPE_ENABLED } from "@/shared/gradescope-switch";
import type { Session } from "../auth/session";
import { AppError } from "../http/errors";
import { createGradescopeFeed, findGradescopeFeed, importGradescope, setPartOf } from "../ingest/gradescope";
import { getMe } from "./me.service";
import { cardAssignmentIds, getItem } from "./planning.service";
import { enrolledCourses } from "./semester-scope";

/** Refuses everything that reads Gradescope while it is switched off, also from an old page or extension. */
function assertEnabled(): void {
  if (!GRADESCOPE_ENABLED) throw new AppError("maintenance", "Gradescope is off for now");
}

/** The student's courses this semester and the Gradescope courses they matched by hand. */
async function context(session: Session, semester: string) {
  const [courses, me] = await Promise.all([enrolledCourses(session, semester), getMe(session)]);
  return { enrolled: new Set(courses.map((c) => c.number)), choices: me.prefs.gradescopeCourses ?? {} };
}

/** Which of the student's Gradescope courses to read. Nothing at all unless they connected it. */
export async function gradescopeCourses(session: Session, body: GradescopeCoursesInput): Promise<GradescopeCourses> {
  assertEnabled();
  if (body.connect) await createGradescopeFeed(session.userId, body.semester);
  else if (!(await findGradescopeFeed(session.userId, body.semester))) return { connected: false, read: [], ask: [] };
  const { enrolled, choices } = await context(session, body.semester);
  const match = matchCourses(body.courses, body.semester, enrolled, choices);
  return { connected: true, read: match.read.slice(0, GRADESCOPE_MAX_COURSES), ask: match.ask };
}

export async function gradescopeImport(session: Session, body: GradescopeImport): Promise<GradescopeImportResult> {
  assertEnabled();
  const { enrolled, choices } = await context(session, body.semester);
  return importGradescope(session.userId, body, enrolled, choices);
}

/** Attach to a Moodle assignment (a joined card: all its questions), separate, or match automatically again; answers with the card to show next. */
export async function putPartOf(session: Session, assignmentId: string, baseId: string | null): Promise<ItemDetail> {
  const attach = baseId !== null && baseId !== "auto";
  await setPartOf(session.userId, attach ? await cardAssignmentIds(session, assignmentId) : [assignmentId], baseId);
  return getItem(session, { kind: "assignment", id: attach ? baseId : assignmentId });
}
