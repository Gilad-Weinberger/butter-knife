import { CourseSearchQuery } from "@/shared/contracts/courses";
import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";
import { searchCourses } from "@/server/services/courses.service";

/** GET /api/v1/courses?semester=&q=: catalog search by number or name. */
export const GET = route(
  { query: CourseSearchQuery, rateLimit: { name: "courses.search", max: 120, windowSeconds: 60 } },
  async ({ session, query }) => reply(await searchCourses(session, query.semester, query.q, query.limit)),
);
