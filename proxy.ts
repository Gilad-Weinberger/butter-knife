import { NextResponse, type NextRequest } from "next/server";
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale } from "./lib/i18n/config";

/**
 * 1. Locale (C4): rewrite /x → /{locale}/x from the NEXT_LOCALE cookie (Hebrew by
 *    default). URLs never show the locale; /he/x or /en/x redirect to /x.
 * 2. Optimistic auth gate: /app/* without a refresh cookie → /login?next=…, and
 *    / with one → /app (/ is the guest calendar).
 *    (the API still verifies every request; this only avoids a flash).
 * 3. A request id for logs.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();

  const first = pathname.split("/")[1];
  if (isLocale(first)) {
    const url = request.nextUrl.clone();
    url.pathname = pathname.slice(first.length + 1) || "/";
    // Temporary and not stored: a remembered redirect would skip setting the cookie next time.
    const res = NextResponse.redirect(url, 307);
    res.headers.set("cache-control", "no-store");
    res.cookies.set(LOCALE_COOKIE, first, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365, httpOnly: true });
    return res;
  }

  const hasSession = request.cookies.has("cfpp_rt") || request.cookies.has("cfpp_at");
  // The public home is the calendar in guest mode; with a session, go straight to the real one.
  if (pathname === "/" && hasSession) {
    const url = request.nextUrl.clone();
    url.pathname = "/app";
    return NextResponse.redirect(url, 307);
  }

  if ((pathname === "/app" || pathname.startsWith("/app/")) && !hasSession) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url, 307);
  }

  const cookie = request.cookies.get(LOCALE_COOKIE)?.value;
  const locale = isLocale(cookie) ? cookie : DEFAULT_LOCALE;
  const url = request.nextUrl.clone();
  url.pathname = `/${locale}${pathname === "/" ? "" : pathname}`;
  const headers = new Headers(request.headers);
  headers.set("x-request-id", requestId);
  const res = NextResponse.rewrite(url, { request: { headers } });
  res.headers.set("x-request-id", requestId);
  return res;
}

export const config = {
  // Everything except API routes, the ICS feed, Next internals and files with an extension.
  matcher: ["/((?!api/|feed/|_next/|_vercel/|.*\\.[\\w]+$).*)"],
};
