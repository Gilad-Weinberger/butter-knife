import { DELETE_LIMITS } from "@/server/http/feedback-limits";
import { intIdParam } from "@/server/http/params";
import { enforceUserLimits } from "@/server/http/rate-limit";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { deleteComment } from "@/server/services/feedback.service";

/** DELETE /api/v1/feedback/comments/:id: my own comment. */
export const DELETE = route<undefined, undefined, true, { id: string }>({}, async ({ session, params }) => {
  const id = intIdParam(params.id, "Comment");
  await enforceUserLimits(session.userId, DELETE_LIMITS);
  await deleteComment(session, id);
  return reply(null, { status: 204 });
});
