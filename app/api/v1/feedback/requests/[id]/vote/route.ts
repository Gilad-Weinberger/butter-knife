import { VOTE_LIMITS } from "@/server/http/feedback-limits";
import { idParam } from "@/server/http/params";
import { enforceUserLimits } from "@/server/http/rate-limit";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { unvote, vote } from "@/server/services/feedback.service";

const handler = (act: typeof vote) =>
  route<undefined, undefined, true, { id: string }>({}, async ({ session, params }) => {
    const id = idParam(params.id, "Request");
    await enforceUserLimits(session.userId, VOTE_LIMITS);
    await act(session, id);
    return reply(null, { status: 204 });
  });

/** PUT /api/v1/feedback/requests/:id/vote: one vote per student; repeating it changes nothing. */
export const PUT = handler(vote);
/** DELETE /api/v1/feedback/requests/:id/vote: take it back. */
export const DELETE = handler(unvote);
