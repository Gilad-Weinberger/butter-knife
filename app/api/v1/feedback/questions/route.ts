import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { listOpenQuestions } from "@/server/services/feedback.service";

/** GET /api/v1/feedback/questions: open questions I haven't answered or skipped. */
export const GET = route({}, async ({ session }) => reply(await listOpenQuestions(session)));
