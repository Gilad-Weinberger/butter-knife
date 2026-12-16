import { itemRoutes } from "@/server/http/item-routes";

/** PATCH /api/v1/assignments/:id/state (If-Match: "version"): status, progress, estimate. */
export const PATCH = itemRoutes("assignment").state;
