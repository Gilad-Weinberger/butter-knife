import { IMAGE_MAX_BYTES } from "@/shared/contracts/feedback";
import { readBytesCapped } from "@/server/http/body";
import { IMAGE_LIMITS } from "@/server/http/feedback-limits";
import { enforceUserLimits } from "@/server/http/rate-limit";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { saveImage } from "@/server/services/admin-images.service";

/** POST /api/v1/feedback/images: one picture as raw bytes (WebP, JPEG or PNG, up to 3 MB), to send with a request or a bug report. */
export const POST = route({ maxBytes: IMAGE_MAX_BYTES }, async ({ session, request }) => {
  await enforceUserLimits(session.userId, IMAGE_LIMITS);
  return reply(await saveImage(session, await readBytesCapped(request, IMAGE_MAX_BYTES)), { status: 201 });
});
