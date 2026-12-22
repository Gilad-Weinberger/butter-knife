"use client";
import { z } from "zod";
import { api } from "@/lib/api-client/fetcher";
import {
  GRADESCOPE_MAX_COURSES,
  GradescopeAssignmentSchema,
  GradescopeCourseSchema,
  GradescopeCoursesSchema,
  GradescopeImportResultSchema,
  type GradescopeAsk,
  type GradescopeCourse,
  type GradescopeCourses,
  type GradescopeImport,
} from "@/shared/contracts/gradescope";
import { ExtensionError, listGradescope, readGradescope, type CaptureOutcome } from "./bridge";
import { markGradescopeSynced } from "./gradescope-last-sync";

/**
 * Gradescope sync (docs/adr/0004): the extension reads the student's course list → the server
 * says which courses to read and which the student must match → the extension reads those
 * pages → the assignments go to the server. Used by onboarding, Settings and the app's refresh.
 */
type Problem = { status: "signed-out" | "closed" | "timeout" | "failed" | "old-extension" | "off" };
export type GradescopeList = { status: "ok"; courses: GradescopeCourse[]; plan: GradescopeCourses } | Problem;
export type GradescopeSyncResult = { status: "ok"; assignments: number; courses: number; ask: GradescopeAsk[] } | Problem;

const Account = z.discriminatedUnion("state", [
  z.object({ state: z.literal("ok"), courses: z.array(GradescopeCourseSchema) }),
  z.object({ state: z.literal("signed_out") }),
  z.object({ state: z.literal("unreadable") }),
]);
const Pages = z.object({ pages: z.array(z.object({ id: z.string(), assignments: z.array(GradescopeAssignmentSchema).nullable() })) });

interface Options {
  /** The student asked to connect: creates the connection. */
  connect?: boolean;
  /** Open Gradescope's sign-in in a tab when they are signed out. */
  signIn?: boolean;
  signal?: AbortSignal;
}

function problem(out: CaptureOutcome): Problem {
  return { status: out.kind === "timeout" ? "timeout" : out.kind === "closed" ? "closed" : "failed" };
}

/** Extensions before 0.7.0 don't know these messages. */
async function ask<T>(run: () => Promise<T>): Promise<T | Problem> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof ExtensionError) return { status: e.code === "bad_request" ? "old-extension" : e.code === "timeout" ? "timeout" : "failed" };
    throw e;
  }
}

/** The student's Gradescope courses and what to do with each. Reads no course page. */
export async function listGradescopeCourses(semester: string, { connect, signIn, signal }: Options = {}): Promise<GradescopeList> {
  const out = await ask(() => listGradescope(signIn ?? false, signal));
  if ("status" in out) return out;
  if (out.kind !== "data") return problem(out);
  const account = Account.safeParse(out.data);
  if (!account.success || account.data.state === "unreadable") return { status: "failed" };
  if (account.data.state === "signed_out") return { status: "signed-out" };
  const courses = account.data.courses.slice(0, 200);
  const plan = await api("/api/v1/gradescope/courses", GradescopeCoursesSchema, { method: "POST", body: { semester, courses, ...(connect ? { connect } : {}) }, signal });
  return plan.connected ? { status: "ok", courses, plan } : { status: "off" };
}

export async function syncGradescope(semester: string, opts: Options = {}): Promise<GradescopeSyncResult> {
  const list = await listGradescopeCourses(semester, opts);
  if (list.status !== "ok") return list;
  const { read, ask: unmatched } = list.plan;
  if (read.length === 0) {
    markGradescopeSynced();
    return { status: "ok", assignments: 0, courses: 0, ask: unmatched };
  }
  const out = await ask(() => readGradescope(read.map((r) => r.id).slice(0, GRADESCOPE_MAX_COURSES), opts.signal));
  if ("status" in out) return out;
  if (out.kind !== "data") return problem(out);
  const parsed = Pages.safeParse(out.data);
  if (!parsed.success) return { status: "failed" };
  const byId = new Map(list.courses.map((c) => [c.id, c]));
  const courses: GradescopeImport["courses"] = parsed.data.pages.flatMap((p) => {
    const c = byId.get(p.id);
    return c && p.assignments ? [{ ...c, assignments: p.assignments.slice(0, 200) }] : [];
  });
  if (courses.length === 0) return { status: "failed" }; // no page could be read: don't call that a success
  const res = await api("/api/v1/gradescope/import", GradescopeImportResultSchema, { method: "POST", body: { semester, courses }, signal: opts.signal });
  markGradescopeSynced();
  return { status: "ok", ...res, ask: unmatched };
}
