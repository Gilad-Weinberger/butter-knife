import { SetStatusBody } from "@/shared/contracts/feedback";
import { idParam } from "@/server/http/params";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { setRequestStatus } from "@/server/services/admin-feedback.service";

/** PATCH /api/v1/admin/feedback/requests/:id: approve, hide or move along. Tells the writer. */
export const PATCH = route<typeof SetStatusBody, undefined, true, { id: string }>({ role: "admin", body: SetStatusBody }, async ({ params, body }) => {
  await setRequestStatus(idParam(params.id, "Request"), body.status);
  return reply(null, { status: 204 });
});
