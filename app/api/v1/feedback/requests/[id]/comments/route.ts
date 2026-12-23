import { CommentsQuery, CreateCommentBody } from "@/shared/contracts/feedback";
import { COMMENT_LIMITS } from "@/server/http/feedback-limits";
import { idParam } from "@/server/http/params";
import { enforceUserLimits } from "@/server/http/rate-limit";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { createComment, listComments } from "@/server/services/feedback.service";

/** GET /api/v1/feedback/requests/:id/comments: oldest first, with their writers' names. */
export const GET = route<undefined, typeof CommentsQuery, true, { id: string }>({ query: CommentsQuery }, async ({ session, params, query }) =>
  reply(await listComments(session, idParam(params.id, "Request"), query.after)),
);

/** POST /api/v1/feedback/requests/:id/comments: shown at once, with my name. */
export const POST = route<typeof CreateCommentBody, undefined, true, { id: string }>(
  { body: CreateCommentBody, idempotent: true, maxBytes: 16 * 1024 },
  async ({ session, params, body }) => {
    const id = idParam(params.id, "Request");
    await enforceUserLimits(session.userId, COMMENT_LIMITS);
    return reply(await createComment(session, id, body.body), { status: 201 });
  },
);
