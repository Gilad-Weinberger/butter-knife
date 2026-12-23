import { AnalyticsEventBody } from "@/shared/contracts/analytics";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { track } from "@/server/observability/analytics";

/** POST /api/v1/events: count a page view or an opened side panel, by name only. Does nothing for a student who turned it off. */
export const POST = route(
  { body: AnalyticsEventBody, maxBytes: 1024, rateLimit: { name: "events", max: 120, windowSeconds: 60 } },
  async ({ session, body }) => {
    if (body.event === "page_viewed") track(session, "page_viewed", { page: body.page, step: body.step });
    else track(session, "peek_opened", { kind: body.kind });
    return reply(null, { status: 204 });
  },
);
