import { itemRoutes } from "@/server/http/item-routes";

/** GET /api/v1/tasks/:id/suggested-slots: the 3 nearest free slots before the deadline. */
export const GET = itemRoutes("task").slots;
