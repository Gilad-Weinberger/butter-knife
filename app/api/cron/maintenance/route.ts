import { z } from "zod";
import { adminDb } from "@/server/db/admin";
import { assertCron } from "@/server/http/cron-auth";
import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";
import { importCatalog } from "@/server/integrations/catalog-importer";
import { AppError } from "@/server/http/errors";

const Query = z.object({ task: z.enum(["catalog", "cleanup"]) });

/** POST /api/cron/maintenance?task=catalog|cleanup (Bearer CRON_SECRET; pg_cron or `npm run cron:local`). */
export const POST = route({ auth: false, skipCsrf: true, query: Query }, async ({ request, query, log }) => {
  assertCron(request);
  if (query.task === "catalog") return reply(await importCatalog(log));
  const { data, error } = await adminDb().rpc("maintenance_cleanup");
  if (error) throw new AppError("internal", `cleanup failed: ${error.code}`);
  return reply(data);
});
