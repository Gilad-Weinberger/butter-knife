import { DEV_USERS, devLogin, isDevUser } from "@/server/auth/dev-login";
import { redirect, safeNext } from "@/server/auth/redirects";
import { devLoginEnabled } from "@/server/env";
import { AppError } from "@/server/http/errors";
import { route } from "@/server/http/route";

/** GET /api/auth/dev-login?as=noa|amit|john|admin. 404 unless NODE_ENV=development and ALLOW_DEV_LOGIN=1. */
export const GET = route({ auth: false }, async ({ request }) => {
  if (!devLoginEnabled()) throw new AppError("not_found");
  const url = new URL(request.url);
  const as = url.searchParams.get("as");
  if (!isDevUser(as)) throw new AppError("validation_failed", `as must be one of ${Object.keys(DEV_USERS).join(", ")}`);
  const cookies = await devLogin(as);
  return redirect(safeNext(url.searchParams.get("next")), cookies);
});
