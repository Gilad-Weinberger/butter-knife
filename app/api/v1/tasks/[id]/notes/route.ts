import { itemRoutes } from "@/server/http/item-routes";

const r = itemRoutes("task");
/** GET /api/v1/tasks/:id/notes */
export const GET = r.getNotes;
/** PUT /api/v1/tasks/:id/notes: { doc, version } (409 when another tab saved first). */
export const PUT = r.putNotes;
