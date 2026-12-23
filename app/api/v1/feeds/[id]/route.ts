import { z } from "zod";
import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";
import { notFound } from "@/server/http/errors";
import { track } from "@/server/observability/analytics";
import { deleteFeed } from "@/server/ingest/feeds";

/** DELETE /api/v1/feeds/:id: disconnect; the stored link is destroyed. */
export const DELETE = route<undefined, undefined, true, { id: string }>({}, async ({ session, params }) => {
  const id = z.uuid().safeParse(params.id);
  if (!id.success) throw notFound("Feed");
  const kind = await deleteFeed(session.userId, id.data);
  track(session, "feed_disconnected", { kind });
  return reply(null, { status: 204 });
});
