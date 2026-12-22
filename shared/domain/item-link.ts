/**
 * The link an item's open button and title use. grades.cs (GR++) links only reach the course's
 * home page, not the assignment, so they are not shown.
 */
export function itemLink(item: { source: string; url: string | null }): string | null {
  return item.source === "grpp" ? null : item.url;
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
export const isNamedSite = (site: string): site is "moodle" | "webwork" | "gradescope" => site === "moodle" || site === "webwork" || site === "gradescope";
