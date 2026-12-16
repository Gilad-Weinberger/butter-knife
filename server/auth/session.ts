import "server-only";
import { createAuthClient, createUserClient, type Db } from "../db/user-client";
import { logger } from "../observability/logger";
import { ACCESS_COOKIE, REFRESH_COOKIE, clearSessionCookies, parseCookies, sessionCookies } from "./cookies";

export interface Session {
  userId: string;
  email: string | null;
  accessToken: string;
  /** Supabase client running as this user: every query is subject to RLS. */
  db: Db;
}

export interface SessionResult {
  session: Session | null;
  /** Set-Cookie headers to attach to the response (rotated or cleared tokens). */
  setCookies: string[];
}

const REFRESH_WINDOW_S = 5 * 60;

// One verifier client per server process so the JWKS fetched by getClaims() stays cached.
let verifier: Db | null = null;
function verifierClient(): Db {
  verifier ??= createAuthClient();
  return verifier;
}

interface VerifiedToken {
  userId: string;
  email: string | null;
  exp: number;
}

async function verify(accessToken: string): Promise<VerifiedToken | null> {
  const { data, error } = await verifierClient().auth.getClaims(accessToken);
  if (error || !data?.claims?.sub) return null;
  const c = data.claims as { sub: string; email?: string; exp?: number; role?: string };
  if (c.role !== "authenticated") return null;
  return { userId: c.sub, email: c.email ?? null, exp: c.exp ?? 0 };
}

async function refresh(refreshToken: string): Promise<{ session: Session; setCookies: string[] } | null> {
  const { data, error } = await createAuthClient().auth.refreshSession({ refresh_token: refreshToken });
  if (error || !data.session || !data.user) {
    if (error) logger.info("auth.refresh_failed", { code: error.code ?? error.name });
    return null;
  }
  const s = data.session;
  return {
    session: { userId: data.user.id, email: data.user.email ?? null, accessToken: s.access_token, db: createUserClient(s.access_token) },
    setCookies: sessionCookies(s.access_token, s.refresh_token, s.expires_at),
  };
}

/**
 * Resolves the caller from the HttpOnly session cookies (PRD §10.6):
 * verify the access token (JWKS via getClaims), and refresh it when it is
 * missing, invalid or within 5 minutes of expiry. A failed refresh clears both cookies.
 */
export async function resolveSession(request: Request): Promise<SessionResult> {
  const cookies = parseCookies(request.headers.get("cookie"));
  const at = cookies.get(ACCESS_COOKIE);
  const rt = cookies.get(REFRESH_COOKIE);

  if (at) {
    const v = await verify(at);
    const now = Math.floor(Date.now() / 1000);
    if (v && v.exp - now > REFRESH_WINDOW_S) {
      return { session: { userId: v.userId, email: v.email, accessToken: at, db: createUserClient(at) }, setCookies: [] };
    }
    if (v && !rt) {
      return { session: { userId: v.userId, email: v.email, accessToken: at, db: createUserClient(at) }, setCookies: [] };
    }
  }

  if (rt) {
    const r = await refresh(rt);
    if (r) return r;
    return { session: null, setCookies: clearSessionCookies() };
  }

  return { session: null, setCookies: at ? clearSessionCookies() : [] };
}
