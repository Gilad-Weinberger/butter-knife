import { QuestionBody } from "@/shared/contracts/feedback";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { createQuestion, listAdminQuestions } from "@/server/services/admin-feedback.service";

/** GET /api/v1/admin/feedback/questions: all questions, newest first. */
export const GET = route({ role: "admin" }, async () => reply(await listAdminQuestions()));

/** POST /api/v1/admin/feedback/questions: a draft. Students see nothing until it is opened. */
export const POST = route({ role: "admin", body: QuestionBody }, async ({ session, body }) => reply(await createQuestion(session.userId, body), { status: 201 }));
