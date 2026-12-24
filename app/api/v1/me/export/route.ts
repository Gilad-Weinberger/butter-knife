import { route } from "@/server/http/route";
import { exportAccount } from "@/server/services/account.service";

/** GET /api/v1/me/export: a ZIP with everything stored about the account (JSON, ICS and pictures). */
export const GET = route({ rateLimit: { name: "me.export", max: 5, windowSeconds: 3600 } }, async ({ session }) => {
  const zip = await exportAccount(session);
  const date = new Date().toISOString().slice(0, 10);
  // In pieces: with pictures it can pass the size our host allows for a whole answer.
  let at = 0;
  const pieces = new ReadableStream<Uint8Array>({
    pull(c) {
      if (at >= zip.length) return c.close();
      c.enqueue(zip.subarray(at, (at += 256 * 1024)));
    },
  });
  return new Response(pieces, {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="butterknife-export-${date}.zip"`,
      "cache-control": "private, no-store",
    },
  });
});
