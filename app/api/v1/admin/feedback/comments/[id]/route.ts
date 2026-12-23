import { intIdParam } from "@/server/http/params";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { deleteAnyComment } from "@/server/services/admin-feedback.service";

/** DELETE /api/v1/admin/feedback/comments/:id: anyone's comment. */
export const DELETE = route<undefined, undefined, true, { id: string }>({ role: "admin" }, async ({ params }) => {
  await deleteAnyComment(intIdParam(params.id, "Comment"));
  return reply(null, { status: 204 });
});
