import { CalendarQuery } from "@/shared/contracts/planning";
import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";
import { getCalendar } from "@/server/services/calendar.service";

/** GET /api/v1/calendar?from=&to=&layers=: lessons, exams, deadlines and work blocks. */
export const GET = route({ query: CalendarQuery }, async ({ session, query }) => {
  const { items, partial } = await getCalendar(session, query);
  return reply({ items }, { meta: partial.length ? { partial } : undefined });
});
