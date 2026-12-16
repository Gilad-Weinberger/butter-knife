import { EnrollmentsQuery, PutEnrollmentsBody } from "@/shared/contracts/courses";
import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";
import { listEnrollments, putEnrollments } from "@/server/services/courses.service";

/** GET /api/v1/enrollments?semester=: the user's courses (including hidden ones). */
export const GET = route({ query: EnrollmentsQuery }, async ({ session, query }) => reply(await listEnrollments(session, query.semester)));

/** PUT /api/v1/enrollments: set the course list for a semester. */
export const PUT = route(
  { body: PutEnrollmentsBody, rateLimit: { name: "enrollments.put", max: 30, windowSeconds: 60 } },
  async ({ session, body }) => reply(await putEnrollments(session, body)),
);
