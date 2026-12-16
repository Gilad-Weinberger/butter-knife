import { itemRoutes } from "@/server/http/item-routes";

/** PATCH /api/v1/tasks/:id/state (If-Match: "version"): status, progress, estimate. */
export const PATCH = itemRoutes("task").state;
