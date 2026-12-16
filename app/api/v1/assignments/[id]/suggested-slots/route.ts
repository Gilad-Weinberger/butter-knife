import { itemRoutes } from "@/server/http/item-routes";

/** GET /api/v1/assignments/:id/suggested-slots: the 3 nearest free slots before the deadline. */
export const GET = itemRoutes("assignment").slots;
