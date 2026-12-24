import { CreateRequestBody, FeedQuery } from "@/shared/contracts/feedback";
import { REQUEST_LIMITS } from "@/server/http/feedback-limits";
import { enforceUserLimits } from "@/server/http/rate-limit";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { createRequest } from "@/server/services/admin-reports.service";
import { listRequests } from "@/server/services/feedback.service";

/** GET /api/v1/feedback/requests: published requests, never with their author, plus my unpublished ones. */
export const GET = route({ query: FeedQuery }, async ({ session, query }) => reply(await listRequests(session, query)));

/** POST /api/v1/feedback/requests: suggest a feature, with up to 3 uploaded pictures. Waits for an admin's approval. */
export const POST = route({ body: CreateRequestBody, idempotent: true, maxBytes: 16 * 1024 }, async ({ session, body }) => {
  await enforceUserLimits(session.userId, REQUEST_LIMITS);
  return reply(await createRequest(session, body), { status: 201 });
});
