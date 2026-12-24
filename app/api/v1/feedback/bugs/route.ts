import { CreateBugBody } from "@/shared/contracts/feedback";
import { BUG_LIMITS } from "@/server/http/feedback-limits";
import { enforceUserLimits } from "@/server/http/rate-limit";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { createBug, listMyBugs } from "@/server/services/admin-reports.service";

/** GET /api/v1/feedback/bugs: my own bug reports. Nobody else but admins sees them. */
export const GET = route({}, async ({ session }) => reply(await listMyBugs(session)));

/** POST /api/v1/feedback/bugs: report a bug. The browser's name comes from the request itself. */
export const POST = route({ body: CreateBugBody, idempotent: true, maxBytes: 16 * 1024 }, async ({ session, body, request }) => {
  await enforceUserLimits(session.userId, BUG_LIMITS);
  return reply(await createBug(session, body, request.headers.get("user-agent")), { status: 201 });
});
