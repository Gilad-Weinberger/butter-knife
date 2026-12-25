import "server-only";
import { adminDb } from "../db/admin";
import { isDev } from "../env";
import type { Database } from "../db/database.types";
import { logger } from "../observability/logger";
import { getConfig } from "../services/config.service";
import { FeedFetchError } from "./fetcher";
import { KeyLockError, lockKey, openKey } from "./key-lock";
import { parseWsSecret, type WsContext } from "./moodle-ws";

type FeedRow = Database["public"]["Tables"]["feeds"]["Row"];

async function storedKey(feedId: string): Promise<string | null> {
  const { data, error } = await adminDb().rpc("read_feed_secret", { p_feed_id: feedId });
  return error ? null : data || null;
}

export interface MoodleKey {
  wwwroot: URL;
  token: string;
  /** What Vault holds now. */
  stored: string;
  /** Not locked with the current secret yet (relockKey). */
  stale: boolean;
}

/** The student's Moodle key, unlocked. Throws KeyLockError when this server can't open it. */
export async function readMoodleKey(feed: { id: string; user_id: string }): Promise<MoodleKey> {
  const stored = await storedKey(feed.id);
  if (!stored) throw new FeedFetchError("auth", "secret missing");
  const { plain, stale } = openKey(feed.user_id, stored);
  return { ...parseWsSecret(plain), stored, stale };
}

/**
 * Saves a key again, locked with the current secret. `replace_feed_secret` is made for reconnecting, so it
 * also resets the feed's health and schedule: those are put back. Never throws: the next sync tries again.
 */
export async function relockKey(feed: FeedRow, stored: string): Promise<void> {
  try {
    const { plain } = openKey(feed.user_id, stored);
    const locked = lockKey(feed.user_id, plain);
    if (openKey(feed.user_id, locked).plain !== plain) throw new Error("the locked key doesn't open");
    // The student may have reconnected since it was read: never put an old key over a new one.
    if ((await storedKey(feed.id)) !== stored) return;
    const db = adminDb();
    const { error } = await db.rpc("replace_feed_secret", { p_feed_id: feed.id, p_secret: locked, p_display_mask: feed.display_mask, p_host: feed.host });
    if (error) throw new Error(`replace_feed_secret: ${error.code}`);
    const { status, consecutive_auth_failures, consecutive_failures, last_error_class, next_poll_at, lease_until } = feed;
    const { error: restoreError } = await db
      .from("feeds")
      .update({ status, consecutive_auth_failures, consecutive_failures, last_error_class, next_poll_at, lease_until })
      .eq("id", feed.id);
    if (restoreError) throw new Error(`feeds: ${restoreError.code}`);
    logger.info("moodle_key.relocked", { feed: feed.id.slice(0, 8) });
  } catch (e) {
    logger.warn("moodle_key.relock_failed", { feed: feed.id.slice(0, 8), message: e instanceof Error ? e.message : String(e) });
  }
}

export interface StudentMoodle extends WsContext {
  feedId: string;
}

/** The student's Moodle web-service context for a semester, or null without a working connection. */
export async function wsContext(userId: string, semester: string): Promise<StudentMoodle | null> {
  const db = adminDb();
  const { data: feed } = await db.from("feeds").select("id, status").eq("user_id", userId).eq("kind", "moodle_ws").eq("semester", semester).maybeSingle();
  if (!feed || feed.status === "broken" || feed.status === "expired") return null;
  let key: MoodleKey;
  try {
    key = await readMoodleKey({ id: feed.id, user_id: userId });
  } catch (e) {
    if (e instanceof KeyLockError) logger.error("moodle_key.locked", { feed: feed.id.slice(0, 8), reason: e.reason });
    else if (!(e instanceof FeedFetchError)) throw e;
    return null;
  }
  const { wwwroot, token } = key;
  return { feedId: feed.id, wwwroot, token, allowList: await getConfig<Record<string, string[]>>("allowed_hosts", {}), allowDevFixtures: isDev() };
}

/** Moodle confirmed the submission: the same update the regular check makes, without waiting for it. */
export async function markSubmitted(feedId: string, eventId: string): Promise<void> {
  const { error } = await adminDb().rpc("ingest_apply_moodle_status", { p_feed_id: feedId, p_submitted: [eventId], p_pending: [] });
  if (error) throw new Error(`ingest_apply_moodle_status: ${error.code}`);
}
