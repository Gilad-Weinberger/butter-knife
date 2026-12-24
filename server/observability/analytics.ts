import "server-only";
import { createHmac } from "node:crypto";
import { after } from "next/server";
import { PostHog } from "posthog-node";
import { PrefsSchema } from "@/shared/contracts/me";
import type { Db } from "../db/user-client";
import { env } from "../env";
import { logger } from "./logger";

/**
 * Usage counts in PostHog's US cloud (docs/analytics.md, docs/adr/0006). The rules, all enforced here:
 * - sent from our server only: no PostHog script, cookie or request in the browser
 * - the student is a keyed hash that only this server can compute; no name, email or IP address
 * - values are numbers, booleans or short fixed words, so titles, notes and links can't get through
 * - a student who turned it off (prefs.analytics === false) is never sent, nor when we can't tell
 */
const HOST = "https://us.i.posthog.com";
const SAFE_VALUE = /^[A-Za-z0-9_.:/-]{1,80}$/;

/** Events about a student. Adding data here means updating the privacy policy too. */
export interface StudentEvents {
  signed_up: { method: "google" | "password" };
  signed_in: { method: "google" | "password" };
  onboarding_step_skipped: { step: string };
  onboarding_completed: Record<string, never>;
  page_viewed: { page: string; step?: string };
  peek_opened: { kind: "assignment" | "task" };
  feed_connected: { kind: string; first_sync: string };
  feed_disconnected: { kind: string };
  extension_synced: { kind: "webwork" | "gradescope" };
  assignment_scheduled: { kind: "assignment" | "task"; hours: number };
  work_block_updated: { change: "time" | "done" | "undone" | "note" };
  work_block_deleted: Record<string, never>;
  task_created: { has_due: boolean; has_course: boolean };
  status_changed: { from: string; to: string };
  progress_changed: { bucket_from: number; bucket_to: number };
  feature_requested: Record<string, never>;
  bug_reported: Record<string, never>;
  moodle_submitted: { files: number };
  feature_voted: Record<string, never>;
  feature_commented: Record<string, never>;
  question_answered: { skipped: boolean };
  claude_connected: Record<string, never>;
  claude_disconnected: Record<string, never>;
  claude_tool_used: { tool: string; write: boolean; outcome: string; ms: number };
}

/** Events about the service, tied to nobody. */
export interface SystemEvents {
  account_deleted: Record<string, never>;
  feed_broken: { kind: string; reason: string };
  feed_recovered: { kind: string };
  api_failed: { route: string; method: string; status: number; code: string };
}

type Props = Record<string, string | number | boolean | undefined>;
interface Student {
  userId: string;
  db: Db;
  /** Set for connected apps (Claude). */
  clientId?: string;
}

let client: PostHog | null = null;

function settings(): { key: string; secret: string } | null {
  const e = env();
  if (!e.POSTHOG_KEY || !e.ANALYTICS_ID_SECRET) return null;
  return { key: e.POSTHOG_KEY, secret: e.ANALYTICS_ID_SECRET };
}

/** The code that stands for a student in PostHog. Different from hashId(), so logs can't be matched to it. */
export function analyticsId(userId: string, secret: string): string {
  // Keeps the old "cfpp" prefix on purpose: changing it would make every student look new.
  return createHmac("sha256", secret).update(`cfpp:analytics:${userId}`).digest("hex").slice(0, 32);
}

/** Keeps numbers, booleans and short fixed words; drops anything that could be free text. */
export function safeProps(props: Props): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(props)) {
    if (typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v)) || (typeof v === "string" && SAFE_VALUE.test(v))) out[k] = v;
  }
  return out;
}

/** /api/v1/tasks/<id>/state → /api/v1/tasks/:id/state. Only plain words survive. */
export function routePattern(pathname: string): string {
  return pathname
    .split("/")
    .map((s) => (s === "" || s === "v1" || /^[a-z-]{1,20}$/.test(s) ? s : ":id"))
    .join("/");
}

async function send(key: string, distinctId: string, event: string, props: Props): Promise<void> {
  client ??= new PostHog(key, { host: HOST, flushAt: 1, flushInterval: 0, disableGeoip: true });
  await client.captureImmediate({
    distinctId,
    event,
    properties: { ...safeProps(props), env: env().NODE_ENV === "production" ? env().APP_ENV : "development" },
    options: { process_person_profile: false },
  });
}

async function allowed(student: Student): Promise<boolean> {
  const { data, error } = await student.db.from("profiles").select("prefs").eq("id", student.userId).maybeSingle();
  if (error || !data) return false;
  const prefs = PrefsSchema.safeParse(data.prefs);
  return prefs.success && prefs.data.analytics !== false;
}

/** Runs after the response is sent. Counting must never slow down or break a request. */
function later(work: () => Promise<void>): void {
  try {
    after(async () => {
      try {
        await work();
      } catch (e) {
        logger.warn("analytics.failed", { error: e instanceof Error ? e.name : "unknown" });
      }
    });
  } catch {
    // Outside a request (scripts, unit tests): nothing to count.
  }
}

export function track<E extends keyof StudentEvents>(student: Student, event: E, props: StudentEvents[E]): void {
  later(async () => {
    const s = settings();
    if (!s || !(await allowed(student))) return;
    await send(s.key, analyticsId(student.userId, s.secret), event, { ...(props as Props), via: student.clientId ? "claude" : "app" });
  });
}

export function trackSystem<E extends keyof SystemEvents>(event: E, props: SystemEvents[E]): void {
  later(async () => {
    const s = settings();
    if (s) await send(s.key, "server", event, props as Props);
  });
}
