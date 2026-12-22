import { GradescopeCoursesBody } from "@/shared/contracts/gradescope";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { gradescopeCourses } from "@/server/services/gradescope.service";

/** POST /api/v1/gradescope/courses: the course list the extension read → which courses to read, and which the student must match. */
export const POST = route(
  { body: GradescopeCoursesBody, allowExtension: true, rateLimit: { name: "gradescope.courses", max: 20, windowSeconds: 600 }, maxBytes: 128 * 1024 },
  async ({ session, body }) => reply(await gradescopeCourses(session, body)),
);
