import { z } from "zod";
import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";
import { notFound } from "@/server/http/errors";
import { refreshFeed } from "@/server/ingest/feeds";

/** POST /api/v1/feeds/:id/refresh: sync now. */
export const POST = route<undefined, undefined, true, { id: string }>(
  { rateLimit: { name: "feeds.refresh", max: 20, windowSeconds: 300 } },
  async ({ session, params }) => {
    const id = z.uuid().safeParse(params.id);
    if (!id.success) throw notFound("Feed");
    return reply(await refreshFeed(session.userId, id.data));
  },
);
