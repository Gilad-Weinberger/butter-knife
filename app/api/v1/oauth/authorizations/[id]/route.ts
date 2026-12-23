import { enforceUserLimits } from "@/server/http/rate-limit";
import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";
import { CONSENT_LIMITS } from "@/server/mcp/limits";
import { getAuthorization } from "@/server/services/oauth.service";

/** GET /api/v1/oauth/authorizations/:id: which app is asking for access. */
export const GET = route<undefined, undefined, true, { id: string }>(
  {},
  async ({ session, params }) => {
    await enforceUserLimits(session.userId, CONSENT_LIMITS);
    return reply(await getAuthorization(session, params.id));
  },
);
