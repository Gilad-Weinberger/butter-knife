import { finishGoogleLogin } from "@/server/auth/oauth";
import { route } from "@/server/http/route";

/** GET /api/auth/callback?code=…&sb_flow_id=… (Supabase redirects here after Google). */
export const GET = route(
  { auth: false, rateLimit: { name: "auth.callback", max: 20, windowSeconds: 600 } },
  async ({ request }) => finishGoogleLogin(request),
);
