import { route } from "@/server/http/route";
import { exportAccount } from "@/server/services/account.service";

/** GET /api/v1/me/export: a ZIP with everything stored about the account (JSON + ICS). */
export const GET = route({ rateLimit: { name: "me.export", max: 5, windowSeconds: 3600 } }, async ({ session }) => {
  const zip = await exportAccount(session);
  const date = new Date().toISOString().slice(0, 10);
  return new Response(zip as BodyInit, {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="cheesefork-export-${date}.zip"`,
      "cache-control": "private, no-store",
    },
  });
});
