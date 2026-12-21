import { WebworkToolsQuery } from "@/shared/contracts/webwork";
import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";
import { webworkTools } from "@/server/services/webwork.service";

/** GET /api/v1/webwork/tools: the LTI activities in the student's Moodle courses, for the extension to open. */
export const GET = route(
  { query: WebworkToolsQuery, rateLimit: { name: "webwork.tools", max: 20, windowSeconds: 600 } },
  async ({ session, query }) => reply(await webworkTools(session, query.semester)),
);
