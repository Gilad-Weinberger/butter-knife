import { AnswerBody } from "@/shared/contracts/feedback";
import { ANSWER_LIMITS } from "@/server/http/feedback-limits";
import { idParam } from "@/server/http/params";
import { enforceUserLimits } from "@/server/http/rate-limit";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { answerQuestion } from "@/server/services/feedback.service";

/** POST /api/v1/feedback/questions/:id/answer: answer or skip, once. */
export const POST = route<typeof AnswerBody, undefined, true, { id: string }>({ body: AnswerBody, maxBytes: 16 * 1024 }, async ({ session, params, body }) => {
  const id = idParam(params.id, "Question");
  await enforceUserLimits(session.userId, ANSWER_LIMITS);
  await answerQuestion(session, id, body);
  return reply(null, { status: 204 });
});
