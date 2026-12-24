import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@/server/auth/session";
import type { Assign, Submission } from "@/server/ingest/moodle-homework";

/** Handing in, from "Yes, submit" to what the student is told, with a Moodle that answers in every way. */
const moodle = vi.hoisted(() => ({ findActivity: vi.fn(), readAssign: vi.fn(), readSubmission: vi.fn(), courseItems: vi.fn(), saveSubmission: vi.fn(), finalizeSubmission: vi.fn(), uploadFile: vi.fn(), siteInfo: vi.fn(), markSubmitted: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/server/env", () => ({ env: () => ({ SUPABASE_SECRET_KEY: "test-secret" }), isDev: () => true }));
vi.mock("@/server/db/admin", () => ({ adminDb: () => ({}) }));
vi.mock("@/server/ingest/moodle-homework", () => moodle);
vi.mock("@/server/ingest/moodle-submit", () => moodle);
vi.mock("@/server/ingest/moodle-ws", () => moodle);
vi.mock("@/server/ingest/ws-context", () => ({ wsContext: async () => ({ feedId: "feed", wwwroot: new URL("https://moodle26.technion.ac.il"), token: "t" }), markSubmitted: moodle.markSubmitted }));
vi.mock("@/server/services/planning.service", () => ({ getItem: async () => ({ status: "submitted" }), patchState: vi.fn() }));
vi.mock("@/server/observability/analytics", () => ({ track: vi.fn() }));

import { FeedFetchError } from "@/server/ingest/fetcher";
import { getHomework, sealReceipt, submit } from "@/server/services/moodle-homework.service";

const row = { title: "HW", source: "moodle", external_id: "10", semester: "2026-1", url: null, removed_at: null };
const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: row, error: null }) };
const session = { userId: "me", db: { from: () => query } } as unknown as Session;
const assign = (over: Partial<Assign> = {}) =>
  ({ id: 51, cmid: 2, dueAt: 0, cutoffAt: 0, opensAt: 0, drafts: false, statementRequired: false, statement: null, otherTypes: false, takesFiles: true, maxFiles: 2, maxBytes: 0, fileTypes: "", attached: [], ...over }) as Assign;
const state = (over: Partial<Submission> = {}): Submission => ({ status: "new", modified: 0, files: [], team: false, canEdit: true, extendedTo: 0, ...over });
const OLD = state({ status: "submitted", modified: 10, files: [{ name: "old.pdf", size: 1 }] });
const NEW = state({ status: "submitted", modified: 20, files: [{ name: "a.pdf", size: 5 }] });
const receipt = () => sealReceipt({ u: "me", a: "hw", i: 7, f: [["a.pdf", 5]], e: Math.floor(Date.now() / 1000) + 60 });
const go = async () => (await submit(session, "hw", { receipt: receipt(), acceptStatement: true })).state;
const says = (code: string) => new FeedFetchError("upstream", code, undefined, code);
const silent = new FeedFetchError("network", "timeout");

beforeEach(() => {
  vi.resetAllMocks();
  moodle.findActivity.mockResolvedValue({ module: "assign", instance: 51, courseId: 7 });
  moodle.siteInfo.mockResolvedValue({ functions: [] });
  moodle.readAssign.mockResolvedValue(assign());
});
/** What Moodle has before, and after. */
const has = (before: Submission, after: Submission | Error) => {
  moodle.readSubmission.mockResolvedValueOnce(before);
  if (after instanceof Error) moodle.readSubmission.mockRejectedValueOnce(after);
  else moodle.readSubmission.mockResolvedValueOnce(after);
};

describe("submitting", () => {
  it("is done only when Moodle has the new files", async () => {
    has(OLD, NEW);
    expect(await go()).toBe("done");
    expect(moodle.saveSubmission).toHaveBeenCalledExactlyOnceWith(expect.anything(), 51, 7);
    expect(moodle.markSubmitted).toHaveBeenCalledOnce();
    has(OLD, { ...NEW, files: [{ name: "other.pdf", size: 1 }] });
    expect(await go()).toBe("unconfirmed");
    has(OLD, silent);
    expect(await go()).toBe("unconfirmed");
  });
  it("says nothing changed only when Moodle still has what it had", async () => {
    moodle.saveSubmission.mockRejectedValue(says("couldnotsavesubmission"));
    has(OLD, OLD);
    expect(await go()).toBe("refused");
    has(state(), state());
    expect(await go()).toBe("refused");
    has(OLD, silent);
    expect(await go()).toBe("unconfirmed");
    has(OLD, { ...OLD, modified: 20, files: [] });
    expect(await go()).toBe("unconfirmed");
  });
  it("believes the files, not the error, when Moodle saved and then failed or went silent", async () => {
    for (const e of [says("dmlwriteexception"), silent]) {
      moodle.saveSubmission.mockRejectedValue(e);
      has(OLD, NEW);
      expect(await go()).toBe("done");
    }
    expect(moodle.saveSubmission).toHaveBeenCalledTimes(2); // never sent again
  });
  it("hands a draft in, and says so when it stays one", async () => {
    moodle.readAssign.mockResolvedValue(assign({ drafts: true }));
    has(state(), NEW);
    expect(await go()).toBe("done");
    expect(moodle.finalizeSubmission).toHaveBeenCalledOnce();
    moodle.finalizeSubmission.mockRejectedValue(says("submissionstatement"));
    has(state(), { ...NEW, status: "draft" });
    expect(await go()).toBe("draft");
    moodle.finalizeSubmission.mockRejectedValue(silent);
    has(state(), { ...NEW, status: "draft" });
    expect(await go()).toBe("unconfirmed");
  });
  it("doesn't start when it closed meanwhile", async () => {
    moodle.readAssign.mockResolvedValue(assign({ cutoffAt: 1 }));
    has(OLD, OLD);
    await expect(go()).rejects.toMatchObject({ code: "conflict" });
    expect(moodle.saveSubmission).not.toHaveBeenCalled();
  });
});

describe("a Moodle problem before submitting", () => {
  it("is a missing permission only when Moodle says so", async () => {
    moodle.readSubmission.mockRejectedValue(says("nopermissions"));
    expect((await getHomework(session, "hw")).reason).toBe("unsupported");
    moodle.readSubmission.mockRejectedValue(says("sitemaintenance"));
    await expect(getHomework(session, "hw")).rejects.toMatchObject({ code: "feed_unreachable" });
    moodle.readSubmission.mockRejectedValue(new FeedFetchError("auth", "x", undefined, "invalidtoken"));
    expect((await getHomework(session, "hw")).reason).toBe("not_connected");
  });
});
