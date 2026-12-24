import { DELETE_LIMITS } from "@/server/http/feedback-limits";
import { idParam } from "@/server/http/params";
import { enforceUserLimits } from "@/server/http/rate-limit";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { deleteBug } from "@/server/services/admin-reports.service";

/** DELETE /api/v1/feedback/bugs/:id: my own bug report, with its pictures. */
export const DELETE = route<undefined, undefined, true, { id: string }>({}, async ({ session, params }) => {
  const id = idParam(params.id, "Report");
  await enforceUserLimits(session.userId, DELETE_LIMITS);
  await deleteBug(session, id);
  return reply(null, { status: 204 });
});
