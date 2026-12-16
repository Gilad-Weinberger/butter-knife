import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";
import { listSemesters } from "@/server/services/semesters.service";

/** GET /api/v1/semesters: all imported semesters plus the current one (FR-SEM). */
export const GET = route({}, async ({ session }) => reply(await listSemesters(session.db)));
