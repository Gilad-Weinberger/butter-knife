import "server-only";
import { createAuthClient, MemoryStorage } from "../db/user-client";
import { appOrigin } from "../env";
import { AppError } from "../http/errors";
import { logger } from "../observability/logger";
import { PKCE_COOKIE, clearCookie, parseCookies, pkceCookie } from "./cookies";
import { postLoginTarget } from "./password";
import { redirect } from "./redirects";

interface PkceState {
  entries: Record<string, string>;
  next: string;
}

/** Starts Google sign-in. Returns the provider URL and the cookie holding the PKCE verifier. */
export async function startGoogleLogin(next: string): Promise<{ url: string; cookie: string }> {
  const storage = new MemoryStorage();
  const client = createAuthClient(storage);
  const { data, error } = await client.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${appOrigin()}/api/auth/callback`,
      skipBrowserRedirect: true,
      queryParams: { prompt: "select_account" },
    },
  });
  if (error || !data.url) {
    logger.warn("auth.oauth_start_failed", { code: error?.code ?? error?.name });
    throw new AppError("upstream_error", "Sign-in is unavailable right now");
  }
  const state: PkceState = { entries: storage.pkceEntries(), next };
  return { url: data.url, cookie: pkceCookie({ s: JSON.stringify(state) }) };
}

/**
 * Completes the OAuth code exchange. On success: session cookies set, the PKCE
 * cookie cleared, and the redirect target is onboarding for new users.
 */
export async function finishGoogleLogin(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const flowId = url.searchParams.get("sb_flow_id");
  const cookies = parseCookies(request.headers.get("cookie"));
  const clear = clearCookie(PKCE_COOKIE);

  let state: PkceState | null = null;
  try {
    const raw = cookies.get(PKCE_COOKIE);
    const outer = raw ? (JSON.parse(raw) as { s?: string }) : null;
    state = outer?.s ? (JSON.parse(outer.s) as PkceState) : null;
  } catch {
    state = null;
  }

  if (!code || !state) {
    const reason = url.searchParams.get("error") ? "denied" : "expired";
    return redirect(`/login?error=${reason}`, [clear]);
  }

  const client = createAuthClient(new MemoryStorage(state.entries));
  const { data, error } = await client.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
  if (error || !data.session) {
    logger.warn("auth.exchange_failed", { code: error?.code ?? error?.name });
    return redirect("/login?error=failed", [clear]);
  }

  // Google has one flow for both: an account made in the last two minutes is a sign-up.
  const isNew = Date.now() - Date.parse(data.session.user.created_at) < 2 * 60_000;
  const out = await postLoginTarget(data.session, state.next, { method: "google", isNew });
  return redirect(out.redirectTo, [clear, ...out.cookies]);
}
