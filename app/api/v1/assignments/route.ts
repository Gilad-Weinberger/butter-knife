import { after } from "next/server";
import { ItemsQuery } from "@/shared/contracts/planning";
import { refreshDueFeedsForUser } from "@/server/ingest/run";
import { logger } from "@/server/observability/logger";
import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";
import { listItems } from "@/server/services/planning.service";

/**
 * GET /api/v1/assignments?semester=: sidebar items (assignments + custom tasks) and Today's focus.
 * After responding, polls any of the user's feeds that are due (refresh on open, ADR-0003).
 */
export const GET = route({ query: ItemsQuery }, async ({ session, query }) => {
  after(() => refreshDueFeedsForUser(session.userId).catch((e) => logger.warn("ingest.refresh_on_open_failed", { message: e instanceof Error ? e.message : String(e) })));
  return reply(await listItems(session, query.semester));
});
