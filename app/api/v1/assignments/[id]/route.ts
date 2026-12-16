import { itemRoutes } from "@/server/http/item-routes";

/** GET /api/v1/assignments/:id: details, history, blocks (404 unless enrolled). */
export const GET = itemRoutes("assignment").detail;
