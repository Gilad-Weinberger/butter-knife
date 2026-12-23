import "server-only";
import type { Session as SbSession } from "@supabase/supabase-js";
import type { PasswordLogin, Signup } from "@/shared/contracts/auth";
import { createAuthClient, createUserClient } from "../db/user-client";
import { AppError } from "../http/errors";
import { track } from "../observability/analytics";
import { logger } from "../observability/logger";
import { sessionCookies } from "./cookies";
import { safeNext } from "./redirects";

export interface LoginOutcome {
  redirectTo: string;
  cookies: string[];
}

/** New users (no onboarded_at) go to onboarding; others to ?next or /app. */
export async function postLoginTarget(session: SbSession, next: string | undefined, how: { method: "google" | "password"; isNew: boolean }): Promise<LoginOutcome> {
  const db = createUserClient(session.access_token);
  track({ userId: session.user.id, db }, how.isNew ? "signed_up" : "signed_in", { method: how.method });
  const { data } = await db.from("profiles").select("onboarded_at").eq("id", session.user.id).maybeSingle();
  return {
    redirectTo: data?.onboarded_at ? safeNext(next) : "/app/onboarding/language",
    cookies: sessionCookies(session.access_token, session.refresh_token, session.expires_at),
  };
}

export async function passwordLogin(body: PasswordLogin): Promise<LoginOutcome> {
  const { data, error } = await createAuthClient().auth.signInWithPassword({ email: body.email, password: body.password });
  if (error || !data.session) {
    // One message for unknown email and wrong password: no account enumeration.
    if (error && error.code !== "invalid_credentials") logger.info("auth.password_login_failed", { code: error.code ?? error.name });
    throw new AppError("unauthenticated", "Wrong email or password");
  }
  return postLoginTarget(data.session, body.next, { method: "password", isNew: false });
}

export async function signup(body: Signup): Promise<LoginOutcome> {
  const { data, error } = await createAuthClient().auth.signUp({
    email: body.email,
    password: body.password,
    options: { data: { full_name: body.displayName } },
  });
  if (error) {
    if (error.code === "weak_password") {
      throw new AppError("validation_failed", "Choose a stronger password", { fieldErrors: { password: ["weak"] } });
    }
    if (error.code === "user_already_exists" || error.code === "email_exists") {
      throw new AppError("conflict", "Couldn't create the account. If you already have one, sign in.");
    }
    if (error.code === "signup_disabled" || error.code === "email_provider_disabled") {
      throw new AppError("maintenance", "Sign-up is closed right now");
    }
    logger.warn("auth.signup_failed", { code: error.code ?? error.name });
    throw new AppError("upstream_error", "Couldn't create the account right now");
  }
  // With email confirmation off, Supabase returns a session. With an existing email it
  // returns a user without identities and no session (anti-enumeration): same message.
  if (!data.session) throw new AppError("conflict", "Couldn't create the account. If you already have one, sign in.");
  return postLoginTarget(data.session, body.next, { method: "password", isNew: true });
}
