import "server-only";
import { FeedFetchError, uploadToMoodle } from "./fetcher";
import { callMoodle, type WsContext } from "./moodle-ws";

/**
 * The only file that changes anything on Moodle, and only when a student presses "Yes, submit":
 * their files go to their own upload area, and then to their own assignment. The caller is
 * server/services/moodle-homework.service.ts, which checks everything first and reads it back after.
 */
export const WRITE_FUNCTIONS = new Set(["mod_assign_save_submission", "mod_assign_submit_for_grading"]);

/** Two of these and the checks around them must fit in one request of ours (60 s). */
const WRITE_TIMEOUT_MS = 18_000;

/** Moodle answers these calls with a list of warnings. Any warning means it didn't do it. */
async function wsWrite(ctx: WsContext, fn: string, params: Record<string, unknown>): Promise<void> {
  if (!WRITE_FUNCTIONS.has(fn)) throw new Error(`refusing to call ${fn}: not a submit function`);
  const res = await callMoodle<unknown>(ctx, fn, params, WRITE_TIMEOUT_MS);
  if (Array.isArray(res) && res.length === 0) return;
  const code = Array.isArray(res) ? String((res[0] as { warningcode?: unknown })?.warningcode ?? "warning") : "unexpected";
  throw new FeedFetchError("upstream", `moodle: ${fn}: ${code}`, undefined, code);
}

/** Replaces the files of the student's submission with the ones in the upload area. */
export const saveSubmission = (ctx: WsContext, assignId: number, area: number) =>
  wsWrite(ctx, "mod_assign_save_submission", { assignmentid: assignId, plugindata: { files_filemanager: area } });

/** Assignments with drafts: hands the draft in. */
export const finalizeSubmission = (ctx: WsContext, assignId: number, acceptStatement: boolean) =>
  wsWrite(ctx, "mod_assign_submit_for_grading", { assignmentid: assignId, acceptsubmissionstatement: acceptStatement });

export interface UploadedFile {
  area: number;
  /** As Moodle saved it: it cleans names. */
  name: string;
}

export async function uploadFile(ctx: WsContext, area: number, file: { name: string; bytes: Uint8Array }): Promise<UploadedFile> {
  const res = await uploadToMoodle(ctx.wwwroot, ctx.token, area, file, ctx);
  const first = Array.isArray(res) ? (res[0] as { itemid?: unknown; filename?: unknown; error?: unknown; errortype?: unknown } | undefined) : null;
  const saved = Number(first?.itemid);
  if (!first || first.error || !Number.isSafeInteger(saved) || saved <= 0 || typeof first.filename !== "string") {
    const code = String((first?.errortype ?? (res as { errorcode?: unknown } | null)?.errorcode ?? "unexpected") || "unexpected");
    throw new FeedFetchError(code === "invalidtoken" ? "auth" : "upstream", `moodle: upload: ${code}`, undefined, code);
  }
  return { area: saved, name: first.filename };
}
