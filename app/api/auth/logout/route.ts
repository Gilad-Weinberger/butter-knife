import { clearSessionCookies } from "@/server/auth/cookies";
import { adminDb, hasAdminKey } from "@/server/db/admin";
import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";

/** POST /api/auth/logout: revoke this session's refresh token and clear the cookies. */
export const POST = route({ auth: false }, async ({ session, setCookie, log }) => {
  if (session && hasAdminKey()) {
    const { error } = await adminDb().auth.admin.signOut(session.accessToken, "local");
    if (error) log.warn("auth.signout_failed", { code: error.code ?? error.name });
  }
  for (const c of clearSessionCookies()) setCookie(c);
  return reply(null, { status: 204 });
});
