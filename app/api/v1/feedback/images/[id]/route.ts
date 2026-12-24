import { idParam } from "@/server/http/params";
import { route } from "@/server/http/route";
import { readImage } from "@/server/services/admin-images.service";

/** GET /api/v1/feedback/images/:id: the picture itself, for its owner, admins, and everyone once its request is published. Its strict CSP is set in next.config.ts. */
export const GET = route<undefined, undefined, true, { id: string }>({}, async ({ session, params }) => {
  const { body, mime } = await readImage(session, idParam(params.id, "Picture"));
  return new Response(body, {
    headers: {
      "content-type": mime,
      "content-disposition": "inline",
      "x-content-type-options": "nosniff",
      "cache-control": "private, max-age=3600",
    },
  });
});
