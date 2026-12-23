import { idParam } from "@/server/http/params";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { questionResults } from "@/server/services/admin-feedback.service";

/** GET /api/v1/admin/feedback/questions/:id/results: counts and text answers, without who gave them. */
export const GET = route<undefined, undefined, true, { id: string }>({ role: "admin" }, async ({ params }) =>
  reply(await questionResults(idParam(params.id, "Question"))),
);
