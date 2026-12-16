import { ItemsQuery } from "@/shared/contracts/planning";
import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";
import { listItems } from "@/server/services/planning.service";

/** GET /api/v1/assignments?semester=: sidebar items (assignments + custom tasks) and Today's focus. */
export const GET = route({ query: ItemsQuery }, async ({ session, query }) => reply(await listItems(session, query.semester)));
