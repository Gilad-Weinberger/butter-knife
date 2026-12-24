import { HOMEWORK_READ_LIMITS } from "@/server/http/moodle-limits";
import { idParam } from "@/server/http/params";
import { enforceUserLimits } from "@/server/http/rate-limit";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { getHomework } from "@/server/services/moodle-homework.service";

/** GET /api/v1/assignments/:id/moodle: what I handed in on Moodle, and whether it can be done from here. */
export const GET = route<undefined, undefined, true, { id: string }>({}, async ({ session, params }) => {
  const id = idParam(params.id, "Assignment");
  await enforceUserLimits(session.userId, HOMEWORK_READ_LIMITS);
  return reply(await getHomework(session, id));
});
