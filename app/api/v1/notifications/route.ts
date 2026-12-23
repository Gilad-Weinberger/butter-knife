import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { listNotifications } from "@/server/services/notifications.service";

/** GET /api/v1/notifications: the bell's list, and how many of our questions wait for an answer. */
export const GET = route({}, async ({ session }) => reply(await listNotifications(session)));
