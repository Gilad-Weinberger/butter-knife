import { SubmitBody } from "@/shared/contracts/moodle-homework";
import { SUBMIT_LIMITS } from "@/server/http/moodle-limits";
import { idParam } from "@/server/http/params";
import { enforceUserLimits } from "@/server/http/rate-limit";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { submit } from "@/server/services/moodle-homework.service";

export const maxDuration = 60;

/** POST /api/v1/assignments/:id/moodle/submit: hand in the uploaded files on Moodle, then ask Moodle what it has. */
export const POST = route<typeof SubmitBody, undefined, true, { id: string }>({ body: SubmitBody, idempotent: true, maxBytes: 16 * 1024 }, async ({ session, params, body }) => {
  const id = idParam(params.id, "Assignment");
  await enforceUserLimits(session.userId, SUBMIT_LIMITS);
  return reply(await submit(session, id, body));
});
