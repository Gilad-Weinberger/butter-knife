import { idParam } from "@/server/http/params";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { closeQuestion } from "@/server/services/admin-feedback.service";

/** POST /api/v1/admin/feedback/questions/:id/close: stop taking answers. */
export const POST = route<undefined, undefined, true, { id: string }>({ role: "admin" }, async ({ params }) => {
  await closeQuestion(idParam(params.id, "Question"));
  return reply(null, { status: 204 });
});
