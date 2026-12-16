import { CreateBlockBody } from "@/shared/contracts/planning";
import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";
import { createBlock } from "@/server/services/blocks.service";

/** POST /api/v1/work-blocks: schedule work (snapped to 15 min, 15 min – 8 h). Send an Idempotency-Key. */
export const POST = route(
  { body: CreateBlockBody, idempotent: true, rateLimit: { name: "blocks.create", max: 120, windowSeconds: 60 } },
  async ({ session, body }) => reply(await createBlock(session, body), { status: 201 }),
);
