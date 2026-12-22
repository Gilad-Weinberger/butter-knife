import { z } from "zod";
import { PartOfBody } from "@/shared/contracts/gradescope";
import { notFound } from "@/server/http/errors";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { putPartOf } from "@/server/services/gradescope.service";

/** PUT /api/v1/assignments/:id/part-of: attach my Gradescope assignment to a Moodle one of the same course, separate it, or match it automatically again. */
export const PUT = route<typeof PartOfBody, undefined, true, { id: string }>(
  { body: PartOfBody, rateLimit: { name: "gradescope.part", max: 60, windowSeconds: 60 } },
  async ({ session, params, body }) => {
    const id = z.uuid().safeParse(params.id);
    if (!id.success) throw notFound("Assignment");
    return reply(await putPartOf(session, id.data, body.baseId));
  },
);
