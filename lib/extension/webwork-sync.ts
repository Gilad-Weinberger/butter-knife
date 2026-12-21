"use client";
import { z } from "zod";
import { api } from "@/lib/api-client/fetcher";
import { WebworkImportResultSchema, WebworkSetSchema, WebworkToolsSchema, type WebworkImport } from "@/shared/contracts/webwork";
import { fetchWebworkSets } from "./bridge";

/**
 * WebWork sync (docs/adr/0004): the server lists the LTI activities in the student's Moodle
 * courses → the extension opens them in the student's browser and reads the set lists → the
 * sets are sent back to the server. Used by onboarding and by the background refresh.
 */
export type WebworkSyncResult =
  | { status: "no-moodle" }
  | { status: "none" }
  | { status: "ok"; sets: number; courses: number }
  | { status: "timeout" | "failed" };

const ExtensionData = z.object({
  courses: z.array(z.object({ courseNumber: z.string(), courseName: z.string(), launchUrl: z.string().optional(), sets: z.array(WebworkSetSchema) })),
  opened: z.number(),
  withSets: z.number(),
});

export const WEBWORK_SYNC_KEY = "cfpp.webwork.lastSync";

export async function syncWebwork(semester: string, signal?: AbortSignal): Promise<WebworkSyncResult> {
  const qs = new URLSearchParams({ semester });
  const tools = await api(`/api/v1/webwork/tools?${qs}`, WebworkToolsSchema, { signal });
  if (!tools.connected) return { status: "no-moodle" };
  const usable = tools.tools.filter((t): t is typeof t & { courseNumber: string } => t.courseNumber !== null);
  if (usable.length === 0) return { status: "none" };
  const out = await fetchWebworkSets(
    usable.map((t) => ({ launchUrl: t.launchUrl, courseNumber: t.courseNumber, courseName: t.courseName })),
    signal,
  );
  if (out.kind === "timeout") return { status: "timeout" };
  if (out.kind !== "data") return { status: "failed" };
  const parsed = ExtensionData.safeParse(out.data);
  if (!parsed.success) return { status: "failed" };
  const courses = parsed.data.courses.filter((c) => /^\d{6}$/.test(c.courseNumber) && c.sets.length > 0);
  if (courses.length === 0) return { status: "none" };
  // Each set links to the launch it was read from; extensions before 0.6.0 don't say which, so the
  // course's first activity (WebWork ones come first) stands in.
  const launchOf = (c: (typeof courses)[number]) => c.launchUrl ?? usable.find((t) => t.courseNumber === c.courseNumber)?.launchUrl;
  const body: WebworkImport = {
    semester,
    courses: courses.map((c) => ({ ...c, courseName: c.courseName.slice(0, 200), launchUrl: launchOf(c), sets: c.sets.slice(0, 200) })),
  };
  const res = await api("/api/v1/webwork/import", WebworkImportResultSchema, { method: "POST", body, signal });
  try {
    localStorage.setItem(WEBWORK_SYNC_KEY, String(Date.now()));
  } catch {
    // storage unavailable: the next app load syncs again
  }
  return { status: "ok", ...res };
}
