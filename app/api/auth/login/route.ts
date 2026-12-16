import { startGoogleLogin } from "@/server/auth/oauth";
import { redirect, safeNext } from "@/server/auth/redirects";
import { route } from "@/server/http/route";

/** GET /api/auth/login?next=/app/... → Google (PKCE verifier kept in an HttpOnly cookie). */
export const GET = route(
  { auth: false, rateLimit: { name: "auth.login", max: 20, windowSeconds: 600 } },
  async ({ request }) => {
    const next = safeNext(new URL(request.url).searchParams.get("next"));
    const { url, cookie } = await startGoogleLogin(next);
    return redirect(url, [cookie]);
  },
);
