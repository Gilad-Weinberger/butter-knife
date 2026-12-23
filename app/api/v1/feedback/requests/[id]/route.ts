import { DELETE_LIMITS } from "@/server/http/feedback-limits";
import { idParam } from "@/server/http/params";
import { enforceUserLimits } from "@/server/http/rate-limit";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { deleteRequest } from "@/server/services/feedback.service";

/** DELETE /api/v1/feedback/requests/:id: my own request, with its votes. */
export const DELETE = route<undefined, undefined, true, { id: string }>({}, async ({ session, params }) => {
  const id = idParam(params.id, "Request");
  await enforceUserLimits(session.userId, DELETE_LIMITS);
  await deleteRequest(session, id);
  return reply(null, { status: 204 });
});
