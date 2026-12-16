import { z } from "zod";
import { PatchTaskBody } from "@/shared/contracts/planning";
import { itemRoutes } from "@/server/http/item-routes";
import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";
import { notFound } from "@/server/http/errors";
import { deleteTask, patchTask } from "@/server/services/planning.service";

type P = { id: string };
const id = (p: P) => {
  const r = z.uuid().safeParse(p.id);
  if (!r.success) throw notFound("Task");
  return r.data;
};

/** GET /api/v1/tasks/:id */
export const GET = itemRoutes("task").detail;

/** PATCH /api/v1/tasks/:id: title, course, due date, estimate. */
export const PATCH = route<typeof PatchTaskBody, undefined, true, P>({ body: PatchTaskBody }, async ({ session, params, body }) =>
  reply(await patchTask(session, id(params), body)),
);

/** DELETE /api/v1/tasks/:id */
export const DELETE = route<undefined, undefined, true, P>({}, async ({ session, params }) => {
  await deleteTask(session, id(params));
  return reply(null, { status: 204 });
});
