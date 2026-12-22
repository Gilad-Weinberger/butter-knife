import { displayToSap } from "./course-number";
import { SEMESTER_CODE_RE } from "./semester";

const GRPP_HOME = "https://grades.cs.technion.ac.il/";

/**
 * grades.cs (GR++) for one course: its login page with the course and semester filled in. The
 * homework page itself needs the student's session in the address (?COOKIE=…), which only the
 * extension may use, inside their browser (docs/adr/0004).
 */
export function grppCourseUrl(courseNumber: string | null | undefined, semester: string): string {
  const sap = courseNumber ? displayToSap(courseNumber) : null;
  return sap && SEMESTER_CODE_RE.test(semester) ? `${GRPP_HOME}${sap}/${semester}/` : GRPP_HOME;
}

/** The link an item's open button and title use. A grades.cs homework without one opens the site itself. */
export function itemLink(item: { source: string; url: string | null }): string | null {
  return item.url ?? (item.source === "grpp" ? GRPP_HOME : null);
}

/**
 * Where an item opens, and which site that is. A Moodle homework handed in as one Gradescope
 * assignment opens there; with several, each part has its own link next to this one. Questions
 * joined without a Moodle homework have no page in common.
 */
export function primaryLink(item: { source: string; url: string | null; parts: ReadonlyArray<{ url: string | null }> }): { url: string; site: string } | null {
  const only = item.parts.length === 1 ? item.parts[0]!.url : null;
  if (only) return { url: only, site: "gradescope" };
  if (item.source === "gradescope" && item.parts.length > 1) return null;
  const url = itemLink(item);
  return url ? { url, site: item.source } : null;
}

/** Sites with a name to show in "Open in …". */
export const isNamedSite = (site: string): site is "moodle" | "grpp" | "webwork" | "gradescope" =>
  site === "moodle" || site === "grpp" || site === "webwork" || site === "gradescope";
