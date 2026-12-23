import { AdminRequestsQuery } from "@/shared/contracts/feedback";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { listAdminRequests } from "@/server/services/admin-feedback.service";

/** GET /api/v1/admin/feedback/requests?status=: requests with their authors. */
export const GET = route({ role: "admin", query: AdminRequestsQuery }, async ({ query }) => reply(await listAdminRequests(query.status)));
