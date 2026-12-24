import { FILE_NAME_HEADER, RECEIPT_HEADER, UPLOAD_MAX_BYTES } from "@/shared/contracts/moodle-homework";
import { readBytesCapped } from "@/server/http/body";
import { AppError } from "@/server/http/errors";
import { UPLOAD_LIMITS } from "@/server/http/moodle-limits";
import { idParam } from "@/server/http/params";
import { enforceUserLimits } from "@/server/http/rate-limit";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { upload } from "@/server/services/moodle-homework.service";

export const maxDuration = 60;

function fileName(request: Request): string {
  try {
    return decodeURIComponent(request.headers.get(FILE_NAME_HEADER) ?? "");
  } catch {
    throw new AppError("invalid_request", "Bad file name");
  }
}

/**
 * POST /api/v1/assignments/:id/moodle/uploads: one file as raw bytes, passed on to my upload area on
 * Moodle and not kept here. Answers with a receipt; send it along with the next file, then with submit.
 */
export const POST = route<undefined, undefined, true, { id: string }>({ maxBytes: UPLOAD_MAX_BYTES }, async ({ session, params, request }) => {
  const id = idParam(params.id, "Assignment");
  await enforceUserLimits(session.userId, UPLOAD_LIMITS);
  const name = fileName(request);
  const bytes = await readBytesCapped(request, UPLOAD_MAX_BYTES);
  return reply(await upload(session, id, { name, bytes }, request.headers.get(RECEIPT_HEADER)), { status: 201 });
});
