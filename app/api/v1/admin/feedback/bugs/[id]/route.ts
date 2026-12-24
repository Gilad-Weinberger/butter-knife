import { SetBugStatusBody } from "@/shared/contracts/feedback";
import { idParam } from "@/server/http/params";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { setBugStatus } from "@/server/services/admin-reports.service";

/** PATCH /api/v1/admin/feedback/bugs/:id: move a bug report along. Tells the student who sent it. */
export const PATCH = route<typeof SetBugStatusBody, undefined, true, { id: string }>({ role: "admin", body: SetBugStatusBody }, async ({ params, body }) => {
  await setBugStatus(idParam(params.id, "Report"), body.status);
  return reply(null, { status: 204 });
});
