import "server-only";
import { CSRF_HEADER, CSRF_VALUE } from "@/shared/contracts/common";
import { AppError } from "./errors";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF defense for mutations (PRD §10.6): SameSite=Lax cookies, plus
 *  1. the custom header `X-CFPP: 1` (a cross-site form or a no-CORS fetch can't
 *     set it, and we never send CORS headers), and
 *  2. the request must come from our own origin: `Origin` equals the app origin,
 *     or, if the browser sent no Origin, `Sec-Fetch-Site` is same-origin. Routes that opt in
 *     also accept our companion extension's origin (`extraOrigins`), still with the header.
 */
export function assertSameOrigin(request: Request, allowedOrigin: string, extraOrigins: readonly string[] = []): void {
  if (SAFE_METHODS.has(request.method)) return;

  if (request.headers.get(CSRF_HEADER) !== CSRF_VALUE) {
    throw new AppError("csrf", "Missing request header");
  }

  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (origin !== null) {
    if (origin !== allowedOrigin && !extraOrigins.includes(origin)) throw new AppError("csrf", "Cross-origin request blocked");
    return;
  }
  if (site === "same-origin") return;
  throw new AppError("csrf", "Cross-origin request blocked");
}
