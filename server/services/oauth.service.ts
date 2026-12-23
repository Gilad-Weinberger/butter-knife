import "server-only";
import { z } from "zod";
import type { OauthDecision, OauthGrant, OauthRequest } from "@/shared/contracts/oauth";
import { redirectKind } from "@/shared/domain/oauth-clients";
import type { Session } from "../auth/session";
import { env } from "../env";
import { AppError, notFound } from "../http/errors";
import { track } from "../observability/analytics";
import { logger } from "../observability/logger";

/**
 * Approving and disconnecting apps, on Supabase's OAuth server. Called over HTTP because the
 * supabase-js helpers need a stored session, which this app never keeps.
 */
const Client = z.object({ id: z.uuid(), name: z.string().nullish() });
const Redirect = z.object({ redirect_url: z.string() });
const Details = z.object({ authorization_id: z.string(), redirect_uri: z.string(), client: Client });
const Grants = z.array(z.object({ client: Client, granted_at: z.string() }));

const AUTHORIZATION_ID_RE = /^[A-Za-z0-9_-]{8,128}$/;

async function call(session: Session, method: "GET" | "POST" | "DELETE", path: string, body?: unknown): Promise<{ status: number; json: unknown }> {
  const e = env();
  let res: Response;
  try {
    res = await fetch(`${e.SUPABASE_URL}/auth/v1${path}`, {
      method,
      headers: { apikey: e.SUPABASE_PUBLISHABLE_KEY, authorization: `Bearer ${session.accessToken}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
      redirect: "error",
    });
  } catch {
    throw new AppError("upstream_error");
  }
  if (res.status === 401) throw new AppError("unauthenticated");
  if (res.status === 429 || res.status >= 500) {
    logger.warn("oauth.upstream_failed", { status: res.status });
    throw new AppError("upstream_error");
  }
  return { status: res.status, json: await res.json().catch(() => null) };
}

function parse<T>(schema: z.ZodType<T>, json: unknown): T {
  const r = schema.safeParse(json);
  if (!r.success) throw new AppError("upstream_error");
  return r.data;
}

/** The app's own name for itself: shown, so kept short and on one line. */
const appName = (name: string | null | undefined) => (name ?? "").replace(/[\p{C}\s]+/gu, " ").trim().slice(0, 60) || "?";

function allowed(uri: string) {
  const kind = redirectKind(uri);
  if (!kind) throw new AppError("forbidden", "This app can't be connected");
  return kind;
}

export async function getAuthorization(session: Session, id: string): Promise<OauthRequest> {
  if (!AUTHORIZATION_ID_RE.test(id)) throw notFound("Request");
  const { status, json } = await call(session, "GET", `/oauth/authorizations/${id}`);
  if (status >= 400) throw notFound("Request"); // expired, used, unknown, or another student's
  const answer = parse(z.union([Details, Redirect]), json);
  if ("redirect_url" in answer) {
    allowed(answer.redirect_url);
    return { kind: "redirect", redirectUrl: answer.redirect_url };
  }
  const kind = allowed(answer.redirect_uri);
  return { kind: "consent", appName: appName(answer.client.name), redirectHost: new URL(answer.redirect_uri).host, local: kind === "local", email: session.email };
}

/** Allow or refuse. The app is checked again here: the page is not what protects the student. */
export async function decideAuthorization(session: Session, id: string, approve: boolean): Promise<OauthDecision> {
  const request = await getAuthorization(session, id);
  if (request.kind === "redirect") return { redirectUrl: request.redirectUrl };
  const { status, json } = await call(session, "POST", `/oauth/authorizations/${id}/consent`, { action: approve ? "approve" : "deny" });
  if (status >= 400) throw notFound("Request");
  const { redirect_url: redirectUrl } = parse(Redirect, json);
  allowed(redirectUrl);
  if (approve) track(session, "claude_connected", {});
  return { redirectUrl };
}

/** The apps this student approved. Empty while the OAuth server is off (404). */
export async function listGrants(session: Session): Promise<OauthGrant[]> {
  const { status, json } = await call(session, "GET", "/user/oauth/grants");
  if (status === 404) return [];
  if (status >= 400) throw new AppError("upstream_error");
  return parse(Grants, json ?? []).map((g) => ({ clientId: g.client.id, appName: appName(g.client.name), grantedAt: g.granted_at }));
}

/** Disconnects an app: Supabase deletes its sessions, and /api/mcp and the database check for those on every request. */
export async function revokeGrant(session: Session, clientId: string): Promise<void> {
  const { status } = await call(session, "DELETE", `/user/oauth/grants?client_id=${encodeURIComponent(clientId)}`);
  if (status === 404) throw notFound("Connection");
  if (status >= 400) throw new AppError("upstream_error");
}
