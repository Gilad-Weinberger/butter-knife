import "server-only";

/** Only same-site relative paths, never "//host" or "/\host" (open-redirect guard). */
export function safeNext(raw: string | null | undefined, fallback = "/app"): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return fallback;
  if (raw.startsWith("/api/")) return fallback;
  return raw.slice(0, 500);
}

export function redirect(location: string, cookies: string[] = [], status = 303): Response {
  const res = new Response(null, { status, headers: { location, "cache-control": "no-store" } });
  for (const c of cookies) res.headers.append("set-cookie", c);
  return res;
}
