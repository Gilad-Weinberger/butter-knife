import { FILES_FILL_LIMITS } from "@/server/http/moodle-limits";
import { enforceUserLimits } from "@/server/http/rate-limit";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { allFiles, fillFiles } from "@/server/services/moodle-homework.service";

export const maxDuration = 60;

/** GET /api/v1/assignments/files: the saved file lists of all my Moodle homework. Never asks Moodle. */
export const GET = route({}, async ({ session }) => reply(await allFiles(session)));

/** POST /api/v1/assignments/files: look up the homework that has no list yet, and return them all. */
export const POST = route({}, async ({ session }) => {
  await enforceUserLimits(session.userId, FILES_FILL_LIMITS);
  return reply(await fillFiles(session));
});
