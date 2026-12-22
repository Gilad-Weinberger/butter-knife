import { GradescopeImportBody } from "@/shared/contracts/gradescope";
import { reply } from "@/server/http/respond";
import { route } from "@/server/http/route";
import { gradescopeImport } from "@/server/services/gradescope.service";

/** POST /api/v1/gradescope/import: assignments the extension read. Also called by the extension's background sync. */
export const POST = route(
  { body: GradescopeImportBody, allowExtension: true, rateLimit: { name: "gradescope.import", max: 20, windowSeconds: 600 }, maxBytes: 512 * 1024 },
  async ({ session, body }) => reply(await gradescopeImport(session, body)),
);
