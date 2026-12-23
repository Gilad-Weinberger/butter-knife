import "server-only";
import { z } from "zod";
import { IDEMPOTENCY_HEADER } from "@/shared/contracts/common";
import { clearSessionCookies } from "../auth/cookies";
import { resolveAppSession, resolveSession, type Session } from "../auth/session";
import { appOrigin } from "../env";
import { routePattern, trackSystem } from "../observability/analytics";
import { createLogger, hashId, type Logger } from "../observability/logger";
import { assertSameOrigin } from "./csrf";
import { AppError, isAppError } from "./errors";
import { findIdempotent, parseIdempotencyKey, storeIdempotent } from "./idempotency";
import { clientIp, enforceRateLimit, type RateLimitRule } from "./rate-limit";
import { errorEnvelope, isReply, jsonEnvelope, type Reply } from "./respond";

const DEFAULT_MAX_BYTES = 256 * 1024;
const REQUEST_ID_RE = /^[A-Za-z0-9-]{8,64}$/;

type Schema = z.ZodType | undefined;
type Infer<S extends Schema> = S extends z.ZodType ? z.infer<S> : undefined;

export interface RouteOptions<B extends Schema, Q extends Schema, A extends boolean> {
  /** true (default): 401 without a session. false: session optional. */
  auth?: A;
  role?: "moderator" | "admin";
  body?: B;
  query?: Q;
  rateLimit?: RateLimitRule;
  /** Honor the Idempotency-Key header (POST creates). */
  idempotent?: boolean;
  maxBytes?: number;
  /** Skip the CSRF check (only for endpoints authenticated otherwise, e.g. cron with a Bearer secret). */
  skipCsrf?: boolean;
  /**
   * For connected apps (/api/mcp): the session comes from an Authorization: Bearer app token.
   * Cookies are ignored, so there is nothing for CSRF to abuse.
   */
  bearer?: boolean;
}

/** Tells Claude where to sign in (RFC 9728). */
const bearerChallenge = () => `Bearer resource_metadata="${appOrigin()}/api/mcp/metadata", scope="email"`;

export interface RouteCtx<B extends Schema, Q extends Schema, A extends boolean, P> {
  request: Request;
  requestId: string;
  log: Logger;
  ip: string;
  session: A extends false ? Session | null : Session;
  body: Infer<B>;
  query: Infer<Q>;
  params: P;
  /** Extra Set-Cookie headers to attach to the response. */
  setCookie(cookie: string): void;
}

type Handler<B extends Schema, Q extends Schema, A extends boolean, P> = (
  ctx: RouteCtx<B, Q, A, P>,
) => Promise<Reply<unknown> | Response>;

const ROLE_RANK = { user: 0, verified: 1, moderator: 2, admin: 3 } as const;

/**
 * The single wrapper every Route Handler uses (PRD §10.2):
 * request id → method/size/content-type → CSRF → session → role → rate limit →
 * idempotency → Zod → handler → envelope, with AppError mapping.
 */
export function route<
  B extends Schema = undefined,
  Q extends Schema = undefined,
  A extends boolean = true,
  P = Record<string, string>,
>(opts: RouteOptions<B, Q, A>, handler: Handler<B, Q, A, P>) {
  return async (request: Request, context?: { params?: Promise<P> }): Promise<Response> => {
    const incoming = request.headers.get("x-request-id");
    const requestId = incoming && REQUEST_ID_RE.test(incoming) ? incoming : crypto.randomUUID();
    const url = new URL(request.url);
    const log = createLogger({ requestId, method: request.method, path: url.pathname });
    const cookies: string[] = [];
    const started = Date.now();
    let hadSession = false;

    const finish = (res: Response): Response => {
      for (const c of cookies) res.headers.append("set-cookie", c);
      log.info("http.request", { status: res.status, ms: Date.now() - started });
      return res;
    };

    try {
      const hasBody = !["GET", "HEAD", "DELETE"].includes(request.method);
      if (!opts.skipCsrf && !opts.bearer) assertSameOrigin(request, appOrigin());

      const declared = Number(request.headers.get("content-length") ?? "0");
      const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
      if (declared > maxBytes) throw new AppError("payload_too_large");

      const ip = clientIp(request);
      const { session, setCookies } = opts.bearer ? { session: await resolveAppSession(request), setCookies: [] } : await resolveSession(request);
      cookies.push(...setCookies);
      hadSession = session !== null;
      const authRequired = opts.auth !== false;
      if (authRequired && !session) throw new AppError("unauthenticated");
      if (session) log.debug("http.user", { user: hashId(session.userId) });

      if (opts.role) {
        if (!session) throw new AppError("unauthenticated");
        const { data } = await session.db.from("profiles").select("role").eq("id", session.userId).maybeSingle();
        if (!data || ROLE_RANK[data.role] < ROLE_RANK[opts.role]) throw new AppError("not_found");
      }

      if (opts.rateLimit) await enforceRateLimit(opts.rateLimit, { userId: session?.userId, ip });

      let body: unknown = undefined;
      if (opts.body) {
        if (!hasBody) throw new AppError("method_not_allowed");
        const type = request.headers.get("content-type") ?? "";
        if (!type.toLowerCase().startsWith("application/json")) throw new AppError("unsupported_media_type");
        // The page closed while sending: an incomplete request, not a fault of ours.
        const text = await request.text().catch(() => {
          throw new AppError("invalid_request", "Body could not be read");
        });
        if (new TextEncoder().encode(text).byteLength > maxBytes) throw new AppError("payload_too_large");
        let json: unknown;
        try {
          json = text.length ? JSON.parse(text) : {};
        } catch {
          throw new AppError("invalid_request", "Body is not valid JSON");
        }
        const parsed = opts.body.safeParse(json);
        if (!parsed.success) throw new AppError("validation_failed", undefined, z.flattenError(parsed.error));
        body = parsed.data;
      }

      let query: unknown = undefined;
      if (opts.query) {
        const parsed = opts.query.safeParse(Object.fromEntries(url.searchParams));
        if (!parsed.success) throw new AppError("validation_failed", undefined, z.flattenError(parsed.error));
        query = parsed.data;
      }

      let idemKey: string | null = null;
      const routeKey = `${request.method} ${url.pathname}`;
      if (opts.idempotent && session) {
        idemKey = parseIdempotencyKey(request.headers.get(IDEMPOTENCY_HEADER));
        if (idemKey) {
          const prior = await findIdempotent(session.userId, idemKey, routeKey);
          if (prior) {
            const res = new Response(prior.status === 204 ? null : JSON.stringify(prior.body), {
              status: prior.status,
              headers: { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store", "x-request-id": requestId, "idempotent-replay": "true" },
            });
            return finish(res);
          }
        }
      }

      const params = ((await context?.params) ?? {}) as P;
      const result = await handler({
        request,
        requestId,
        log,
        ip,
        session: session as RouteCtx<B, Q, A, P>["session"],
        body: body as Infer<B>,
        query: query as Infer<Q>,
        params,
        setCookie: (c) => cookies.push(c),
      });

      const res = isReply(result) ? jsonEnvelope(result, requestId) : result;
      if (idemKey && session && res.status < 300) {
        const stored = res.status === 204 ? null : await res.clone().json().catch(() => null);
        await storeIdempotent(session.userId, idemKey, routeKey, { status: res.status, body: stored });
      }
      return finish(res);
    } catch (e) {
      if (isAppError(e)) {
        // A service rejected a session that verified (e.g. the account was deleted): drop its cookies.
        if (e.code === "unauthenticated" && hadSession && !opts.bearer) cookies.push(...clearSessionCookies());
        if (e.status >= 500) {
          log.error("http.app_error", { code: e.code, message: e.message });
          trackSystem("api_failed", { route: routePattern(url.pathname), method: request.method, status: e.status, code: e.code });
        }
        const res = errorEnvelope(e, requestId);
        if (opts.bearer && e.status === 401) res.headers.set("www-authenticate", bearerChallenge());
        return finish(res);
      }
      log.error("http.unhandled", { error: e instanceof Error ? `${e.name}: ${e.message}` : String(e) });
      trackSystem("api_failed", { route: routePattern(url.pathname), method: request.method, status: 500, code: "unhandled" });
      return finish(errorEnvelope(new AppError("internal"), requestId));
    }
  };
}
