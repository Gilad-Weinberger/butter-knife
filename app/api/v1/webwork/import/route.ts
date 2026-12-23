import { WebworkImportBody } from "@/shared/contracts/webwork";
import { route } from "@/server/http/route";
import { reply } from "@/server/http/respond";
import { track } from "@/server/observability/analytics";
import { webworkImport } from "@/server/services/webwork.service";

/** POST /api/v1/webwork/import: WebWork sets the extension read, stored as the student's assignments. Also called by the extension's background sync. */
export const POST = route(
  { body: WebworkImportBody, rateLimit: { name: "webwork.import", max: 20, windowSeconds: 600 }, maxBytes: 128 * 1024 },
  async ({ session, body }) => {
    const result = await webworkImport(session, body);
    track(session, "extension_synced", { kind: "webwork" });
    return reply(result);
  },
);
