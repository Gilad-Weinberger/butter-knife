import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";

/** GET /api/health: liveness only, no database call. */
export const GET = route({ auth: false }, async () => reply({ ok: true, time: new Date().toISOString() }));
