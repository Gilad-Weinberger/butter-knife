/**
 * The page a student was on before they opened Feedback, to attach to a bug report. Kept in memory
 * only: never the address's query, and ids are left out.
 */
let last: string | null = null;

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

export function cleanPath(pathname: string): string {
  const path = pathname.replace(/^\/(he|en)(?=\/|$)/, "").replace(UUID, ":id") || "/";
  return /^\/[\w/:.-]{0,199}$/.test(path) ? path : "/";
}

export function rememberPage(pathname: string): void {
  const path = cleanPath(pathname);
  if (!path.startsWith("/app/feedback")) last = path;
}

/** Undefined after a reload of the feedback page itself. */
export const pageBeforeFeedback = (): string | undefined => last ?? undefined;
