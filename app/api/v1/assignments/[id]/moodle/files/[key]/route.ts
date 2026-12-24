import { notFound } from "@/server/http/errors";
import { FILE_OPEN_LIMITS } from "@/server/http/moodle-limits";
import { idParam } from "@/server/http/params";
import { enforceUserLimits } from "@/server/http/rate-limit";
import { route } from "@/server/http/route";
import { openFile } from "@/server/services/moodle-homework.service";

export const maxDuration = 60;

/**
 * GET /api/v1/assignments/:id/moodle/files/:key: one file, straight from Moodle and never kept.
 * Only a real PDF is shown by the browser. Everything else is a download, so nothing a course
 * uploaded can run as a page of ours.
 */
export const GET = route<undefined, undefined, true, { id: string; key: string }>({}, async ({ session, params }) => {
  const id = idParam(params.id, "Assignment");
  if (!/^[\w-]{32}$/.test(params.key)) throw notFound("File");
  await enforceUserLimits(session.userId, FILE_OPEN_LIMITS);
  const file = await openFile(session, id, params.key);
  // It opens in a tab of its own: Moodle's page helps more there than an error message.
  if ("fallback" in file) return new Response(null, { status: 303, headers: { location: file.fallback ?? "/app", "cache-control": "no-store" } });
  const plain = file.name.replace(/[^\x20-\x7e]|["\\%]/g, "_");
  const encoded = encodeURIComponent(file.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return new Response(file.body, {
    headers: {
      "content-type": file.pdf ? "application/pdf" : "application/octet-stream",
      "content-disposition": `${file.pdf ? "inline" : "attachment"}; filename="${plain}"; filename*=UTF-8''${encoded}`,
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store",
    },
  });
});
