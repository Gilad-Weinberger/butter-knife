import "server-only";
import { appOrigin } from "../env";

/** Session cookies (PRD §10.6). Never readable by JavaScript. */
export const ACCESS_COOKIE = "cfpp_at";
export const REFRESH_COOKIE = "cfpp_rt";
export const PKCE_COOKIE = "cfpp_pkce";
export const LOCALE_COOKIE = "NEXT_LOCALE";

const REFRESH_MAX_AGE = 60 * 60 * 24 * 30; // 30 days; Supabase rotates the token on every refresh
const PKCE_MAX_AGE = 60 * 10;

function secureFlag(): boolean {
  const { hostname, protocol } = new URL(appOrigin());
  return protocol === "https:" || !(hostname === "localhost" || hostname === "127.0.0.1");
}

export interface CookieOptions {
  maxAge?: number;
  httpOnly?: boolean;
  sameSite?: "Lax" | "Strict";
  path?: string;
}

export function serializeCookie(name: string, value: string, opts: CookieOptions = {}): string {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${opts.path ?? "/"}`, `SameSite=${opts.sameSite ?? "Lax"}`];
  if (opts.httpOnly ?? true) parts.push("HttpOnly");
  if (secureFlag()) parts.push("Secure");
  if (opts.maxAge !== undefined) parts.push(`Max-Age=${Math.max(0, Math.floor(opts.maxAge))}`);
  return parts.join("; ");
}

export function clearCookie(name: string): string {
  return serializeCookie(name, "", { maxAge: 0 });
}

export function parseCookies(header: string | null): Map<string, string> {
  const out = new Map<string, string>();
  if (!header) return out;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const raw = part.slice(i + 1).trim();
    try {
      out.set(k, decodeURIComponent(raw));
    } catch {
      out.set(k, raw);
    }
  }
  return out;
}

export function sessionCookies(accessToken: string, refreshToken: string, expiresAt: number | undefined): string[] {
  const now = Math.floor(Date.now() / 1000);
  const atMaxAge = expiresAt ? expiresAt - now : 3600;
  return [
    serializeCookie(ACCESS_COOKIE, accessToken, { maxAge: atMaxAge }),
    serializeCookie(REFRESH_COOKIE, refreshToken, { maxAge: REFRESH_MAX_AGE }),
  ];
}

export function clearSessionCookies(): string[] {
  return [clearCookie(ACCESS_COOKIE), clearCookie(REFRESH_COOKIE)];
}

export function pkceCookie(entries: Record<string, string>): string {
  return serializeCookie(PKCE_COOKIE, JSON.stringify(entries), { maxAge: PKCE_MAX_AGE });
}

/** Locale is read by proxy.ts for the internal [locale] rewrite, so it isn't HttpOnly-critical; keep it HttpOnly anyway. */
export function localeCookie(locale: string): string {
  return serializeCookie(LOCALE_COOKIE, locale, { maxAge: 60 * 60 * 24 * 365 });
}
