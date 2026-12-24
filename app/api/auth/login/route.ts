import { startGoogleLogin } from "@/server/auth/oauth";
import { AppError } from "@/server/http/errors";
import { redirect, safeNext } from "@/server/auth/redirects";
import { route } from "@/server/http/route";

/** GET /api/auth/login?next=/app/... → Google (PKCE verifier kept in an HttpOnly cookie). */
export const GET = route(
  { auth: false, rateLimit: { name: "auth.login", max: 20, windowSeconds: 600 } },
  async ({ request }) => {
    const next = safeNext(new URL(request.url).searchParams.get("next"));
    try {
      const { url, cookie } = await startGoogleLogin(next);
      return redirect(url, [cookie]);
    } catch (e) {
      // A page the student is looking at, not an API call: back to it, with a message.
      if (!(e instanceof AppError)) throw e;
      return redirect(`/login?error=failed&next=${encodeURIComponent(next)}`);
    }
  },
);
