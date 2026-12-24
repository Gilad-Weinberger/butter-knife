import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Assign, Submission } from "@/server/ingest/moodle-homework";

vi.mock("server-only", () => ({}));
vi.mock("@/server/env", () => ({ env: () => ({ SUPABASE_SECRET_KEY: "test-secret" }), isDev: () => true }));

let service: typeof import("@/server/services/moodle-homework.service");
let submitApi: typeof import("@/server/ingest/moodle-submit");
let ws: typeof import("@/server/ingest/moodle-ws");
let text: typeof import("@/server/ingest/moodle-homework");
beforeAll(async () => {
  service = await import("@/server/services/moodle-homework.service");
  submitApi = await import("@/server/ingest/moodle-submit");
  ws = await import("@/server/ingest/moodle-ws");
  text = await import("@/server/ingest/moodle-homework");
}, 30_000); // loads a lot of code, slow on a busy computer

const NOW = 1_800_000_000;
const assign = (over: Partial<Assign> = {}): Assign => ({
  id: 1, cmid: 2, dueAt: NOW + 100, cutoffAt: 0, opensAt: 0, drafts: false, statementRequired: false, statement: null,
  otherTypes: false, takesFiles: true, maxFiles: 1, maxBytes: 0, fileTypes: "", attached: [], ...over,
});
const sub = (over: Partial<Submission> = {}): Submission => ({ status: "new", modified: 10, files: [], team: false, canEdit: true, extendedTo: 0, ...over });
const ALL = ["mod_assign_save_submission", "mod_assign_get_submission_status", "mod_assign_get_assignments", "mod_assign_submit_for_grading"];

describe("when it can be handed in here", () => {
  const reason = (a: Partial<Assign> = {}, s: Partial<Submission> = {}, f: string[] = ALL) => service.submitReason(assign(a), sub(s), f, NOW);
  it("allows an ordinary assignment, also after the due date and when Moodle lists no functions", () => {
    expect(reason()).toBeNull();
    expect(reason({ dueAt: NOW - 100 })).toBeNull();
    expect(reason({}, {}, [])).toBeNull();
  });
  it("sends everything else to Moodle, with the reason", () => {
    expect(reason({}, {}, ["mod_assign_get_assignments"])).toBe("unsupported");
    expect(reason({ drafts: true }, {}, ALL.slice(0, 3))).toBe("unsupported");
    expect(reason({ takesFiles: false })).toBe("other_type");
    expect(reason({ otherTypes: true })).toBe("other_type");
    expect(reason({ fileTypes: "strange_group" })).toBe("other_type");
    expect(reason({ opensAt: NOW + 5 })).toBe("not_open");
    expect(reason({ cutoffAt: NOW - 5 })).toBe("closed");
    expect(reason({ cutoffAt: NOW - 5 }, { extendedTo: NOW + 50 })).toBeNull();
    expect(reason({}, { canEdit: false })).toBe("locked");
    expect(reason({ statementRequired: true })).toBe("statement_unavailable");
    expect(reason({ statementRequired: true, statement: "mine" })).toBeNull();
  });
});

describe("the upload receipt", () => {
  const data = { u: "student", a: "assignment", i: 7, f: [["a.pdf", 5]] as Array<[string, number]>, e: NOW + 60 };
  it("opens only for the same student and assignment, in time and unchanged", () => {
    const sealed = service.sealReceipt(data);
    expect(service.openReceipt(sealed, "student", "assignment", NOW)).toEqual(data);
    expect(service.openReceipt(sealed, "other", "assignment", NOW)).toBeNull();
    expect(service.openReceipt(sealed, "student", "other", NOW)).toBeNull();
    expect(service.openReceipt(sealed, "student", "assignment", NOW + 60)).toBeNull();
    const [payload, mac] = sealed.split(".");
    const forged = Buffer.from(JSON.stringify({ ...data, i: 8 })).toString("base64url");
    expect(service.openReceipt(`${forged}.${mac}`, "student", "assignment", NOW)).toBeNull();
    for (const bad of ["", ".", payload!, `${payload}.`, `${sealed}.x`]) expect(service.openReceipt(bad, "student", "assignment", NOW)).toBeNull();
  });
  it("is worthless without files: an empty upload would erase an earlier submission", () => {
    expect(service.openReceipt(service.sealReceipt({ ...data, f: [] }), "student", "assignment", NOW)).toBeNull();
  });
});

describe("reading back what Moodle has", () => {
  const receipt = { u: "s", a: "a", i: 7, f: [["a.pdf", 5], ["b.pdf", 6]] as Array<[string, number]>, e: 0 };
  const files = [{ name: "b.pdf", size: 6 }, { name: "a.pdf", size: 5 }];
  it("confirms the same files in any order", () => expect(service.sameFiles(receipt, sub({ status: "submitted", modified: 20, files }), sub())).toBe(true));
  it("doesn't confirm other files, sizes or a missing one", () => {
    expect(service.sameFiles(receipt, sub({ modified: 20, files: [files[0]!] }), sub())).toBe(false);
    expect(service.sameFiles(receipt, sub({ modified: 20, files: [files[0]!, { name: "a.pdf", size: 9 }] }), sub())).toBe(false);
    expect(service.sameFiles(receipt, sub({ modified: 20, files: [files[0]!, files[0]!] }), sub())).toBe(false);
  });
  it("says nothing changed only when that is so", () => {
    const old = sub({ status: "submitted", modified: 10, files });
    expect(service.unchanged(old, old)).toBe(true);
    expect(service.unchanged(sub({ modified: 12 }), sub({ status: null }))).toBe(true);
    expect(service.unchanged({ ...old, modified: 20 }, old)).toBe(false);
    expect(service.unchanged({ ...old, status: "draft" }, old)).toBe(false);
    expect(service.unchanged({ ...old, files: [files[0]!] }, old)).toBe(false);
  });
  it("doesn't take the earlier submission for the new one", () => {
    const old = sub({ status: "submitted", modified: 10, files });
    expect(service.sameFiles(receipt, old, old)).toBe(false);
  });
});

describe("showing a file", () => {
  const stream = (...parts: string[]) => new ReadableStream<Uint8Array>({ start(c) { parts.forEach((p) => c.enqueue(new TextEncoder().encode(p))); c.close(); } });
  it("knows a PDF by its first bytes, even in tiny pieces, and loses nothing", async () => {
    const a = await service.sniffPdf(stream("%P", "DF", "-1.4 rest"));
    expect(a.pdf).toBe(true);
    expect(await new Response(a.body).text()).toBe("%PDF-1.4 rest");
    const b = await service.sniffPdf(stream("<script>"));
    expect(b.pdf).toBe(false);
    expect(await new Response(b.body).text()).toBe("<script>");
    expect((await service.sniffPdf(stream())).pdf).toBe(false);
  });
  it("turns Moodle's texts into plain text", () => expect(text.plainText("<p>Mine &amp; <b>only</b></p><script>x</script>")).toBe("Mine & only\nx"));
});

describe("reading and writing stay apart", () => {
  const ctx = { wwwroot: new URL("https://moodle.technion.ac.il"), token: "x", allowList: {}, allowDevFixtures: false };
  it("the reading call refuses to submit", async () => {
    for (const fn of submitApi.WRITE_FUNCTIONS) {
      expect(ws.READ_ONLY_FUNCTIONS.has(fn)).toBe(false);
      await expect(ws.wsCall(ctx, fn)).rejects.toThrow(/allow-list/);
    }
  });
  it("only one file can submit, and only one service uses it", () => {
    const users = (needle: RegExp) =>
      ["server", "app"].flatMap((dir) =>
        (readdirSync(path.join(process.cwd(), dir), { recursive: true }) as string[])
          .filter((f) => /\.tsx?$/.test(f) && needle.test(readFileSync(path.join(process.cwd(), dir, f), "utf8")))
          .map((f) => path.basename(f)),
      );
    expect(users(/\bcallMoodle\b/).sort()).toEqual(["moodle-submit.ts", "moodle-ws.ts"]);
    expect(users(/from "[^"]*\/moodle-submit"/)).toEqual(["moodle-homework.service.ts"]);
    expect(users(/\buploadToMoodle\b/).sort()).toEqual(["fetcher.ts", "moodle-submit.ts"]);
  });
});
