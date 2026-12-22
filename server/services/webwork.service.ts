import "server-only";
import type { WebworkImport, WebworkImportResult, WebworkTools } from "@/shared/contracts/webwork";
import type { Session } from "../auth/session";
import { AppError } from "../http/errors";
import { importWebwork, listWebworkTools } from "../ingest/webwork";
import { getMe } from "./me.service";
import { resolveSemester } from "./semester-scope";

/** Disconnected in Settings → Plugins: the extension's own schedule must not bring it back. */
async function isOff(session: Session): Promise<boolean> {
  return (await getMe(session)).prefs.disabledPlugins?.includes("webwork") ?? false;
}

/** WebWork through the companion extension (docs/adr/0004). */
export async function webworkTools(session: Session, explicitSemester: string | undefined): Promise<WebworkTools> {
  const semester = await resolveSemester(session, explicitSemester);
  if (!semester) throw new AppError("validation_failed", "No semester");
  if (await isOff(session)) return { semester, connected: true, tools: [] };
  return listWebworkTools(session.userId, semester);
}

export async function webworkImport(session: Session, body: WebworkImport): Promise<WebworkImportResult> {
  if (await isOff(session)) return { sets: 0, courses: 0 };
  return importWebwork(session.userId, body);
}
