import { GradescopeImportBody } from "@/shared/contracts/gradescope";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { track } from "@/server/observability/analytics";
import { gradescopeImport } from "@/server/services/gradescope.service";

/** POST /api/v1/gradescope/import: assignments the extension read. Also called by the extension's background sync. */
export const POST = route(
  { body: GradescopeImportBody, rateLimit: { name: "gradescope.import", max: 20, windowSeconds: 600 }, maxBytes: 512 * 1024 },
  async ({ session, body }) => {
    const result = await gradescopeImport(session, body);
    track(session, "extension_synced", { kind: "gradescope" });
    return reply(result);
  },
);
