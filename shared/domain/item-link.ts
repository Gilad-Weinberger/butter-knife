/**
 * The link an item's open button and title use. grades.cs (GR++) links only reach the course's
 * home page, not the assignment, so they are not shown.
 */
export function itemLink(item: { source: string; url: string | null }): string | null {
  return item.source === "grpp" ? null : item.url;
}
