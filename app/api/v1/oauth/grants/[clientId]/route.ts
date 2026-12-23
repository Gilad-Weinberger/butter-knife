import { z } from "zod";
import { notFound } from "@/server/http/errors";
import { enforceUserLimits } from "@/server/http/rate-limit";
import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";
import { REVOKE_LIMITS } from "@/server/mcp/limits";
import { track } from "@/server/observability/analytics";
import { revokeGrant } from "@/server/services/oauth.service";

/** DELETE /api/v1/oauth/grants/:clientId: disconnect an app. It loses access at once. */
export const DELETE = route<undefined, undefined, true, { clientId: string }>(
  {},
  async ({ session, params }) => {
    const id = z.uuid().safeParse(params.clientId);
    if (!id.success) throw notFound("Connection");
    await enforceUserLimits(session.userId, REVOKE_LIMITS);
    await revokeGrant(session, id.data);
    track(session, "claude_disconnected", {});
    return reply(null, { status: 204 });
  },
);
