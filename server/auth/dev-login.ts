import "server-only";
import { createAuthClient } from "../db/user-client";
import { devLoginEnabled, env } from "../env";
import { AppError } from "../http/errors";
import { sessionCookies } from "./cookies";

/** Fake accounts created by S10. Development only (ALLOW_DEV_LOGIN=1). */
export const DEV_USERS = {
  noa: "noa@dev.cfpp.local",
  amit: "amit@dev.cfpp.local",
  john: "john@dev.cfpp.local",
  admin: "admin@dev.cfpp.local",
} as const;
export type DevUser = keyof typeof DEV_USERS;

export function isDevUser(v: string | null): v is DevUser {
  return v !== null && Object.hasOwn(DEV_USERS, v);
}

export async function devLogin(as: DevUser): Promise<string[]> {
  if (!devLoginEnabled()) throw new AppError("not_found");
  const { data, error } = await createAuthClient().auth.signInWithPassword({
    email: DEV_USERS[as],
    password: env().DEV_LOGIN_PASSWORD!,
  });
  if (error || !data.session) throw new AppError("unauthenticated", "Dev user missing; run the S10 seed");
  const s = data.session;
  return sessionCookies(s.access_token, s.refresh_token, s.expires_at);
}
