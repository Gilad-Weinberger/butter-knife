import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { pendingSummary } from "@/server/services/admin-feedback.service";

/** GET /api/v1/admin/feedback/summary: requests waiting for approval, and new bug reports. */
export const GET = route({ role: "admin" }, async () => reply(await pendingSummary()));
