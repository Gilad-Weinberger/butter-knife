import { FeedBody } from "@/shared/contracts/feeds";
import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";
import { createFeed, listFeeds } from "@/server/ingest/feeds";

/** GET /api/v1/feeds: the user's connected calendars (masked; the link itself never leaves Vault). */
export const GET = route({}, async ({ session }) => reply(await listFeeds(session.db, session.userId)));

/** POST /api/v1/feeds: connect (or reconnect) a calendar link and sync it once. */
export const POST = route(
  { body: FeedBody, idempotent: true, rateLimit: { name: "feeds.create", max: 10, windowSeconds: 600 } },
  async ({ session, body }) => reply(await createFeed(session.userId, body), { status: 201 }),
);
