import "server-only";
import type { WebworkImport, WebworkImportResult, WebworkTools } from "@/shared/contracts/webwork";
import type { Session } from "../auth/session";
import { AppError } from "../http/errors";
import { importWebwork, listWebworkTools } from "../ingest/webwork";
import { resolveSemester } from "./semester-scope";

/** WebWork through the companion extension (docs/adr/0004). */
export async function webworkTools(session: Session, explicitSemester: string | undefined): Promise<WebworkTools> {
  const semester = await resolveSemester(session, explicitSemester);
  if (!semester) throw new AppError("validation_failed", "No semester");
  return listWebworkTools(session.userId, semester);
}

export function webworkImport(session: Session, body: WebworkImport): Promise<WebworkImportResult> {
  return importWebwork(session.userId, body);
}
