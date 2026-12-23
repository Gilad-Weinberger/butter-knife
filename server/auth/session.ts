import "server-only";
import { createAuthClient, createUserClient, type Db } from "../db/user-client";
import { env } from "../env";
import { AppError } from "../http/errors";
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
  const c = data.claims as { sub: string; email?: string; exp?: number; role?: string; client_id?: string };
  if (c.role !== "authenticated") return null;
  // A connected app's token (it carries client_id) is good for /api/mcp only, never as a website session.
  if (c.client_id !== undefined) return null;
  return { userId: c.sub, email: c.email ?? null, exp: c.exp ?? 0 };
}

/** Decodes the header (0) or payload (1) of a JWT. Proves nothing: the signature is checked elsewhere. */
function tokenPart(token: string, index: 0 | 1): Record<string, unknown> | null {
  try {
    const part: unknown = JSON.parse(Buffer.from(token.split(".")[index] ?? "", "base64url").toString("utf8"));
    return part && typeof part === "object" ? (part as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function refresh(refreshToken: string): Promise<{ session: Session; setCookies: string[] } | null> {
  const { data, error } = await createAuthClient().auth.refreshSession({ refresh_token: refreshToken });
  if (error || !data.session || !data.user) {
    if (error) logger.info("auth.refresh_failed", { code: error.code ?? error.name });
    return null;
  }
  const s = data.session;
  // An app's refresh token put in the website's cookie must not become a website session either.
  const payload = tokenPart(s.access_token, 1);
  if (!payload || payload.client_id !== undefined) {
    logger.warn("auth.refresh_app_token");
    return null;
  }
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

// ---------------------------------------------------------------------------
// Connected apps (Claude): Authorization: Bearer, /api/mcp only
// ---------------------------------------------------------------------------

export interface AppSession extends Session {
  /** The OAuth client the student approved. */
  clientId: string;
}

const MAX_TOKEN_CHARS = 4096;
const TOKEN_RE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const KEYS_TTL_MS = 10 * 60_000;
const KEYS_MIN_INTERVAL_MS = 30_000;

type SigningKey = { kid: string; kty: string; key_ops: string[]; alg?: string };
let signingKeys: { keys: SigningKey[]; fetchedAt: number } = { keys: [], fetchedAt: 0 };
let keysTriedAt = 0;
let keysLoading: Promise<void> | null = null;

async function loadSigningKeys(): Promise<void> {
  try {
    const res = await fetch(`${env().SUPABASE_URL}/auth/v1/.well-known/jwks.json`, { signal: AbortSignal.timeout(5000), cache: "no-store" });
    if (!res.ok) throw new Error(`jwks ${res.status}`);
    const { keys } = (await res.json()) as { keys: SigningKey[] };
    signingKeys = { keys, fetchedAt: Date.now() };
  } catch {
    logger.warn("auth.jwks_unavailable");
  }
}

/**
 * The project's public keys. An unknown key id asks Supabase again at most once every
 * 30 seconds, so made-up tokens can't turn into a stream of outgoing requests.
 */
async function signingKey(kid: string): Promise<SigningKey | null> {
  const find = () => signingKeys.keys.find((k) => k.kid === kid) ?? null;
  const known = find();
  if (known && Date.now() - signingKeys.fetchedAt < KEYS_TTL_MS) return known;
  if (!keysLoading && Date.now() - keysTriedAt >= KEYS_MIN_INTERVAL_MS) {
    keysTriedAt = Date.now();
    keysLoading = loadSigningKeys().finally(() => (keysLoading = null));
  }
  await keysLoading; // requests that arrive together wait for the same answer
  // Asked and got nothing at all: we can't tell, which is not the same as a bad token.
  if (!signingKeys.keys.length) throw new AppError("maintenance");
  return find();
}

/**
 * The student behind a connected app's token, or null. Cheap checks come first (shape, size,
 * signature, issuer), then one database call: is the approval still there? Disconnecting
 * deletes the app's session, so it stops working at once and not when its token expires.
 */
export async function resolveAppSession(request: Request): Promise<AppSession | null> {
  const [scheme, token, ...rest] = (request.headers.get("authorization") ?? "").split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !token || rest.length > 0) return null;
  if (token.length > MAX_TOKEN_CHARS || !TOKEN_RE.test(token)) return null;

  const header = tokenPart(token, 0);
  if (header?.alg !== "ES256" || typeof header.kid !== "string") return null;
  const key = await signingKey(header.kid);
  if (!key) return null;

  let claims: Record<string, unknown>;
  try {
    const { data, error } = await verifierClient().auth.getClaims(token, { jwks: { keys: [key] } });
    if (error || !data) return null;
    claims = data.claims;
  } catch {
    return null; // malformed beyond what the library maps to an error
  }
  const { sub, client_id: clientId, session_id: sessionId, email } = claims;
  if (typeof sub !== "string" || typeof clientId !== "string" || typeof sessionId !== "string") return null;
  if (claims.role !== "authenticated" || claims.aud !== "authenticated" || claims.iss !== `${env().SUPABASE_URL}/auth/v1`) return null;

  const db = createUserClient(token);
  const { data: active, error } = await db.rpc("app_session_active");
  if (error) {
    logger.warn("auth.app_session_check_failed", { errorCode: error.code });
    throw new AppError("maintenance");
  }
  if (active !== true) return null;
  return { userId: sub, email: typeof email === "string" ? email : null, accessToken: token, db, clientId };
}
