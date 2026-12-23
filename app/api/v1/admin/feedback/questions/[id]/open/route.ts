import { idParam } from "@/server/http/params";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { openQuestion } from "@/server/services/admin-feedback.service";

/** POST /api/v1/admin/feedback/questions/:id/open: show it to everyone and notify every student, once. */
export const POST = route<undefined, undefined, true, { id: string }>({ role: "admin" }, async ({ params }) => {
  await openQuestion(idParam(params.id, "Question"));
  return reply(null, { status: 204 });
});
