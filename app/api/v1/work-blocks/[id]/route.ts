import { z } from "zod";
import { PatchBlockBody } from "@/shared/contracts/planning";
import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";
import { notFound } from "@/server/http/errors";
import { deleteBlock, patchBlock } from "@/server/services/blocks.service";

type P = { id: string };
const id = (p: P) => {
  const r = z.uuid().safeParse(p.id);
  if (!r.success) throw notFound("Work block");
  return r.data;
};

/** PATCH /api/v1/work-blocks/:id: move, resize, note, done. */
export const PATCH = route<typeof PatchBlockBody, undefined, true, P>(
  { body: PatchBlockBody, rateLimit: { name: "blocks.patch", max: 240, windowSeconds: 60 } },
  async ({ session, params, body }) => reply(await patchBlock(session, id(params), body)),
);

/** DELETE /api/v1/work-blocks/:id */
export const DELETE = route<undefined, undefined, true, P>({}, async ({ session, params }) => {
  await deleteBlock(session, id(params));
  return reply(null, { status: 204 });
});
