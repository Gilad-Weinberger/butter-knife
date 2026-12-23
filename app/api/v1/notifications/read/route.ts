import { MarkReadBody } from "@/shared/contracts/notifications";
import { READ_LIMITS } from "@/server/http/feedback-limits";
import { enforceUserLimits } from "@/server/http/rate-limit";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { markRead } from "@/server/services/notifications.service";

/** POST /api/v1/notifications/read: some of mine, or all up to an id. */
export const POST = route({ body: MarkReadBody }, async ({ session, body }) => {
  await enforceUserLimits(session.userId, READ_LIMITS);
  await markRead(session, body);
  return reply(null, { status: 204 });
});
