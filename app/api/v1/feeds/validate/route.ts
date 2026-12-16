import { FeedBody } from "@/shared/contracts/feeds";
import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";
import { previewFeed } from "@/server/ingest/feeds";

/** POST /api/v1/feeds/validate: fetch and parse a link, store nothing ("Found N events in M courses"). */
export const POST = route(
  { body: FeedBody, rateLimit: { name: "feeds.validate", max: 20, windowSeconds: 600 } },
  async ({ session, body }) => reply(await previewFeed(session.db, body)),
);
