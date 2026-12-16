import { SignupBody } from "@/shared/contracts/auth";
import { signup } from "@/server/auth/password";
import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";

/** POST /api/auth/signup {email, password, displayName, next?} → account + session cookies + {redirectTo}. */
export const POST = route(
  { auth: false, body: SignupBody, rateLimit: { name: "auth.signup", max: 5, windowSeconds: 3600 } },
  async ({ body, setCookie }) => {
    const out = await signup(body);
    for (const c of out.cookies) setCookie(c);
    return reply({ redirectTo: out.redirectTo }, { status: 201 });
  },
);
