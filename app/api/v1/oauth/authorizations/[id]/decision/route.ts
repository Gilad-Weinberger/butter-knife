import { OauthDecisionBody } from "@/shared/contracts/oauth";
import { enforceUserLimits } from "@/server/http/rate-limit";
import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";
import { CONSENT_LIMITS } from "@/server/mcp/limits";
import { decideAuthorization } from "@/server/services/oauth.service";

/** POST /api/v1/oauth/authorizations/:id/decision: allow the app or not. */
export const POST = route<typeof OauthDecisionBody, undefined, true, { id: string }>(
  { body: OauthDecisionBody },
  async ({ session, params, body }) => {
    await enforceUserLimits(session.userId, CONSENT_LIMITS);
    return reply(await decideAuthorization(session, params.id, body.approve));
  },
);
