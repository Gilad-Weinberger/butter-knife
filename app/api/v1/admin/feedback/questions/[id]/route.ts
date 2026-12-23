import { QuestionBody } from "@/shared/contracts/feedback";
import { idParam } from "@/server/http/params";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { deleteQuestion, updateQuestion } from "@/server/services/admin-feedback.service";

/** PATCH /api/v1/admin/feedback/questions/:id: rewrite a draft. 409 once it was opened. */
export const PATCH = route<typeof QuestionBody, undefined, true, { id: string }>({ role: "admin", body: QuestionBody }, async ({ params, body }) =>
  reply(await updateQuestion(idParam(params.id, "Question"), body)),
);

/** DELETE /api/v1/admin/feedback/questions/:id: a draft only. */
export const DELETE = route<undefined, undefined, true, { id: string }>({ role: "admin" }, async ({ params }) => {
  await deleteQuestion(idParam(params.id, "Question"));
  return reply(null, { status: 204 });
});
