import { z } from "zod";
import { assertCron } from "@/server/http/cron-auth";
import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";
import { runIngest } from "@/server/ingest/run";

const Query = z.object({ limit: z.coerce.number().int().min(1).max(200).default(40) });

/** POST /api/cron/ingest (Bearer CRON_SECRET): one polling tick (ADR-0003). */
export const POST = route({ auth: false, skipCsrf: true, query: Query }, async ({ request, query }) => {
  assertCron(request);
  return reply(await runIngest(query.limit));
});
