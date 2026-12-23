import { enforceUserLimits } from "@/server/http/rate-limit";
import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";
import { GRANTS_LIMITS } from "@/server/mcp/limits";
import { listGrants } from "@/server/services/oauth.service";

/** GET /api/v1/oauth/grants: the apps this student connected. */
export const GET = route({}, async ({ session }) => {
  await enforceUserLimits(session.userId, GRANTS_LIMITS);
  return reply(await listGrants(session));
});
