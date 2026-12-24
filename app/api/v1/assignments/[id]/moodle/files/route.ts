import { AssignmentFilesQuery, ChooseFilesBody } from "@/shared/contracts/moodle-homework";
import { FILES_CHOOSE_LIMITS, FILES_READ_LIMITS } from "@/server/http/moodle-limits";
import { idParam } from "@/server/http/params";
import { enforceUserLimits } from "@/server/http/rate-limit";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { chooseFiles, getFiles } from "@/server/services/moodle-homework.service";

/** GET /api/v1/assignments/:id/moodle/files: the assignment's own files. ?all=1 adds everything in the course to choose from. */
export const GET = route<undefined, typeof AssignmentFilesQuery, true, { id: string }>({ query: AssignmentFilesQuery }, async ({ session, params, query }) => {
  const id = idParam(params.id, "Assignment");
  await enforceUserLimits(session.userId, FILES_READ_LIMITS);
  return reply(await getFiles(session, id, query.all === "1"));
});

/** PUT /api/v1/assignments/:id/moodle/files: remember which course files belong to it, for me. */
export const PUT = route<typeof ChooseFilesBody, undefined, true, { id: string }>({ body: ChooseFilesBody }, async ({ session, params, body }) => {
  const id = idParam(params.id, "Assignment");
  await enforceUserLimits(session.userId, FILES_CHOOSE_LIMITS);
  await chooseFiles(session, id, body);
  return reply(null, { status: 204 });
});
