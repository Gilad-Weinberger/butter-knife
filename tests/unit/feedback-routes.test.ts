import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/server/http/errors";

let role = "user";
const db = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role } }) }) }) }) };
vi.mock("@/server/auth/session", () => ({ resolveSession: async () => ({ session: { userId: "11111111-1111-4111-8111-111111111111", db }, setCookies: [] }) }));
vi.mock("@/server/env", () => ({ appOrigin: () => "http://localhost:3000" }));
vi.mock("@/server/http/rate-limit", () => ({ enforceRateLimit: vi.fn(), enforceUserLimits: vi.fn(), clientIp: () => "127.0.0.1" }));
vi.mock("@/server/http/idempotency", () => ({ findIdempotent: vi.fn(), storeIdempotent: vi.fn(), parseIdempotencyKey: () => null }));
const admin = vi.hoisted(() => ({
  pendingSummary: vi.fn(async () => ({ pending: 2, newBugs: 1 })),
  listAdminRequests: vi.fn(async () => []),
  setRequestStatus: vi.fn(),
  deleteAnyComment: vi.fn(),
  listAdminQuestions: vi.fn(async () => []),
  createQuestion: vi.fn(async () => ({})),
  updateQuestion: vi.fn(async () => ({})),
  deleteQuestion: vi.fn(),
  openQuestion: vi.fn(),
  closeQuestion: vi.fn(),
  questionResults: vi.fn(async () => ({})),
}));
vi.mock("@/server/services/admin-feedback.service", () => admin);
const student = vi.hoisted(() => ({ answerQuestion: vi.fn(), vote: vi.fn(), unvote: vi.fn(), listOpenQuestions: vi.fn(), getRequest: vi.fn(async () => ({})), listComments: vi.fn(async () => ({ items: [], nextAfter: null })), createComment: vi.fn(async () => ({ id: 5, createdAt: "x" })), deleteComment: vi.fn() }));
vi.mock("@/server/services/feedback.service", () => student);
const reports = vi.hoisted(() => ({ createRequest: vi.fn(async () => ({ id: "x" })), deleteRequest: vi.fn(), createBug: vi.fn(async () => ({ id: "x" })), listMyBugs: vi.fn(async () => []), deleteBug: vi.fn(), listAdminBugs: vi.fn(async () => ({ items: [], nextOffset: null })), setBugStatus: vi.fn() }));
vi.mock("@/server/services/admin-reports.service", () => reports);

const ID = "22222222-2222-4222-8222-222222222222";
type Handler = (r: Request, c?: { params: Promise<{ id: string }> }) => Promise<Response>;
const call = (h: unknown, method: string, body?: unknown, id = ID) =>
  (h as Handler)(
    new Request("http://localhost:3000/api/v1/x", {
      method,
      headers: { "x-cfpp": "1", origin: "http://localhost:3000", "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );

const summary = await import("@/app/api/v1/admin/feedback/summary/route");
const requests = await import("@/app/api/v1/admin/feedback/requests/route");
const request = await import("@/app/api/v1/admin/feedback/requests/[id]/route");
const questions = await import("@/app/api/v1/admin/feedback/questions/route");
const question = await import("@/app/api/v1/admin/feedback/questions/[id]/route");
const open = await import("@/app/api/v1/admin/feedback/questions/[id]/open/route");
const close = await import("@/app/api/v1/admin/feedback/questions/[id]/close/route");
const results = await import("@/app/api/v1/admin/feedback/questions/[id]/results/route");
const answer = await import("@/app/api/v1/feedback/questions/[id]/answer/route");
const vote = await import("@/app/api/v1/feedback/requests/[id]/vote/route");
const one = await import("@/app/api/v1/feedback/requests/[id]/route");
const comments = await import("@/app/api/v1/feedback/requests/[id]/comments/route");
const comment = await import("@/app/api/v1/feedback/comments/[id]/route");
const anyComment = await import("@/app/api/v1/admin/feedback/comments/[id]/route");
const allRequests = await import("@/app/api/v1/feedback/requests/route");
const bugs = await import("@/app/api/v1/feedback/bugs/route");
const bug = await import("@/app/api/v1/feedback/bugs/[id]/route");
const adminBugs = await import("@/app/api/v1/admin/feedback/bugs/route");
const adminBug = await import("@/app/api/v1/admin/feedback/bugs/[id]/route");
const draft = { kind: "text", promptHe: "שאלה" };

const ADMIN_CALLS: Array<[string, unknown, string, unknown?, string?]> = [
  ["summary", summary.GET, "GET"],
  ["requests", requests.GET, "GET"],
  ["set status", request.PATCH, "PATCH", { status: "open" }],
  ["questions", questions.GET, "GET"],
  ["create", questions.POST, "POST", draft],
  ["update", question.PATCH, "PATCH", draft],
  ["delete", question.DELETE, "DELETE"],
  ["open", open.POST, "POST"],
  ["close", close.POST, "POST"],
  ["results", results.GET, "GET"],
  ["bugs", adminBugs.GET, "GET"],
  ["bug status", adminBug.PATCH, "PATCH", { status: "fixed" }],
  ["delete a comment", anyComment.DELETE, "DELETE", undefined, "5"],
];

beforeEach(() => {
  role = "user";
  vi.clearAllMocks();
});

describe("admin routes", () => {
  it.each(ADMIN_CALLS)("%s: 404 for students and moderators, and nothing runs", async (_n, h, method, body, id) => {
    for (role of ["user", "verified", "moderator"]) expect((await call(h, method, body, id)).status).toBe(404);
    for (const f of Object.values(admin)) expect(f).not.toHaveBeenCalled();
  });
  it.each(ADMIN_CALLS)("%s: works for an admin", async (_n, h, method, body, id) => {
    role = "admin";
    expect((await call(h, method, body, id)).status).toBeLessThan(300);
  });
  it("can't send a request back to pending", async () => {
    role = "admin";
    expect((await call(request.PATCH, "PATCH", { status: "pending" })).status).toBe(422);
  });
});

describe("student routes", () => {
  it("a malformed id is a 404", async () => {
    expect((await call(vote.PUT, "PUT", undefined, "nope")).status).toBe(404);
    expect((await call(answer.POST, "POST", { skip: true }, "nope")).status).toBe(404);
    expect(student.vote).not.toHaveBeenCalled();
  });
  it("votes and takes the vote back", async () => {
    expect((await call(vote.PUT, "PUT")).status).toBe(204);
    expect((await call(vote.DELETE, "DELETE")).status).toBe(204);
    expect([student.vote.mock.calls.length, student.unvote.mock.calls.length]).toEqual([1, 1]);
  });
  it("opens a request and its comments", async () => {
    expect((await call(one.GET, "GET")).status).toBe(200);
    expect((await call(comments.GET, "GET")).status).toBe(200);
    expect(student.listComments).toHaveBeenCalledWith(expect.anything(), ID, 0);
    student.getRequest.mockRejectedValueOnce(new AppError("not_found"));
    expect((await call(one.GET, "GET")).status).toBe(404);
  });
  it("comments, trimmed, and deletes a comment", async () => {
    expect((await call(comments.POST, "POST", { body: " hi " })).status).toBe(201);
    expect(student.createComment).toHaveBeenCalledWith(expect.anything(), ID, "hi");
    expect((await call(comments.POST, "POST", { body: " " })).status).toBe(422);
    expect((await call(comment.DELETE, "DELETE", undefined, "5")).status).toBe(204);
    expect(student.deleteComment).toHaveBeenCalledWith(expect.anything(), 5);
  });
  it("a malformed comment id is a 404", async () => {
    role = "admin";
    for (const id of ["0", "-1", "1.5", "5x", ID, "9999999999999999"]) {
      expect((await call(comment.DELETE, "DELETE", undefined, id)).status, id).toBe(404);
      expect((await call(anyComment.DELETE, "DELETE", undefined, id)).status, id).toBe(404);
    }
    expect(student.deleteComment).not.toHaveBeenCalled();
    expect(admin.deleteAnyComment).not.toHaveBeenCalled();
  });
  it("a second answer is a 409", async () => {
    student.answerQuestion.mockRejectedValueOnce(new AppError("conflict"));
    expect((await call(answer.POST, "POST", { skip: true })).status).toBe(409);
  });
});

describe("pictures and bug reports", () => {
  const P = ["33333333-3333-4333-8333-333333333331", "33333333-3333-4333-8333-333333333332", "33333333-3333-4333-8333-333333333333", "33333333-3333-4333-8333-333333333334"];
  it("takes up to 3 different pictures", async () => {
    expect((await call(allRequests.POST, "POST", { title: "Dark mode", images: P.slice(0, 3) })).status).toBe(201);
    for (const images of [P, [P[0], P[0]], ["../etc"]]) expect((await call(allRequests.POST, "POST", { title: "Dark mode", images })).status).toBe(422);
    expect((await call(allRequests.POST, "POST", { title: "Dark mode" })).status).toBe(201);
    expect(reports.createRequest).toHaveBeenLastCalledWith(expect.anything(), { title: "Dark mode", images: [] });
  });
  it("takes a bug report from any student, without an address's query", async () => {
    expect((await call(bugs.POST, "POST", { body: "It broke", page: "/app/a/:id" })).status).toBe(201);
    expect((await call(bugs.POST, "POST", { body: "It broke", page: "/app?token=1" })).status).toBe(422);
    expect((await call(bugs.POST, "POST", { body: " x " })).status).toBe(422);
    expect((await call(bugs.POST, "POST", { body: "It broke", browser: "made up" })).status).toBe(422);
    expect((await call(bug.DELETE, "DELETE")).status).toBe(204);
  });
  it("only takes statuses that exist", async () => {
    role = "admin";
    expect((await call(adminBug.PATCH, "PATCH", { status: "done" })).status).toBe(422);
  });
});
