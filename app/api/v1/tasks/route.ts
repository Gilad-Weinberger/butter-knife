import { CreateTaskBody } from "@/shared/contracts/planning";
import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";
import { createTask } from "@/server/services/planning.service";

/** POST /api/v1/tasks: a personal task. */
export const POST = route(
  { body: CreateTaskBody, idempotent: true, rateLimit: { name: "tasks.create", max: 60, windowSeconds: 60 } },
  async ({ session, body }) => reply(await createTask(session, body), { status: 201 }),
);
