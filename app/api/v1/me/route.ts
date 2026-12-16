import { DeleteMeBody, PatchMeBody } from "@/shared/contracts/me";
import { clearSessionCookies, localeCookie } from "@/server/auth/cookies";
import { deleteAccount } from "@/server/services/account.service";
import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";
import { getMe, patchMe } from "@/server/services/me.service";

/** GET /api/v1/me: profile, preferences and feature flags. */
export const GET = route({}, async ({ session }) => reply(await getMe(session)));

/** PATCH /api/v1/me: language, theme, semester, prefs, onboarding done. Sets NEXT_LOCALE on language change. */
export const PATCH = route(
  { body: PatchMeBody, rateLimit: { name: "me.patch", max: 60, windowSeconds: 60 } },
  async ({ session, body, setCookie }) => {
    const me = await patchMe(session, body);
    if (body.locale) setCookie(localeCookie(body.locale));
    return reply(me);
  },
);

/** DELETE /api/v1/me: { confirm: "DELETE" }. Immediate and permanent (plan C13); signs out. */
export const DELETE = route(
  { body: DeleteMeBody, rateLimit: { name: "me.delete", max: 3, windowSeconds: 3600 } },
  async ({ session, setCookie }) => {
    await deleteAccount(session);
    for (const c of clearSessionCookies()) setCookie(c);
    return reply(null, { status: 204 });
  },
);
