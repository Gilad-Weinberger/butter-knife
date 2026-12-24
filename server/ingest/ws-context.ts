import "server-only";
import { adminDb } from "../db/admin";
import { isDev } from "../env";
import { getConfig } from "../services/config.service";
import { parseWsSecret, type WsContext } from "./moodle-ws";

export interface StudentMoodle extends WsContext {
  feedId: string;
}

/** The student's Moodle web-service context for a semester, or null without a working connection. */
export async function wsContext(userId: string, semester: string): Promise<StudentMoodle | null> {
  const db = adminDb();
  const { data: feed } = await db.from("feeds").select("id, status").eq("user_id", userId).eq("kind", "moodle_ws").eq("semester", semester).maybeSingle();
  if (!feed || feed.status === "broken" || feed.status === "expired") return null;
  const { data: secret } = await db.rpc("read_feed_secret", { p_feed_id: feed.id });
  if (!secret) return null;
  const { wwwroot, token } = parseWsSecret(secret);
  return { feedId: feed.id, wwwroot, token, allowList: await getConfig<Record<string, string[]>>("allowed_hosts", {}), allowDevFixtures: isDev() };
}

/** Moodle confirmed the submission: the same update the regular check makes, without waiting for it. */
export async function markSubmitted(feedId: string, eventId: string): Promise<void> {
  const { error } = await adminDb().rpc("ingest_apply_moodle_status", { p_feed_id: feedId, p_submitted: [eventId], p_pending: [] });
  if (error) throw new Error(`ingest_apply_moodle_status: ${error.code}`);
}
