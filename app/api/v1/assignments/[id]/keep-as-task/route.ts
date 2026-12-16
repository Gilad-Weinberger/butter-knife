import { z } from "zod";
import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";
import { notFound } from "@/server/http/errors";
import { keepAsTask } from "@/server/services/planning.service";

/** POST /api/v1/assignments/:id/keep-as-task: copy a removed assignment into a personal task. */
export const POST = route<undefined, undefined, true, { id: string }>({ idempotent: true }, async ({ session, params }) => {
  const id = z.uuid().safeParse(params.id);
  if (!id.success) throw notFound("Assignment");
  return reply(await keepAsTask(session, id.data), { status: 201 });
});
