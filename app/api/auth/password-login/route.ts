import { PasswordLoginBody } from "@/shared/contracts/auth";
import { passwordLogin } from "@/server/auth/password";
import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";

/** POST /api/auth/password-login {email, password, next?} → session cookies + {redirectTo}. */
export const POST = route(
  { auth: false, body: PasswordLoginBody, rateLimit: { name: "auth.password", max: 10, windowSeconds: 600 } },
  async ({ body, setCookie }) => {
    const out = await passwordLogin(body);
    for (const c of out.cookies) setCookie(c);
    return reply({ redirectTo: out.redirectTo });
  },
);
