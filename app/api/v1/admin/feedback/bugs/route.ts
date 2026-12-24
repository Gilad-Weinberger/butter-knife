import { AdminBugsQuery } from "@/shared/contracts/feedback";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { listAdminBugs } from "@/server/services/admin-reports.service";

/** GET /api/v1/admin/feedback/bugs?status=&offset=: bug reports with who sent them. */
export const GET = route({ role: "admin", query: AdminBugsQuery }, async ({ query }) => reply(await listAdminBugs(query)));
