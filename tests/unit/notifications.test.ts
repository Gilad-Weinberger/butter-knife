import { describe, expect, it } from "vitest";
import { buildNotifications, type Lookup, type NotificationRow } from "@/server/services/notifications.service";
import { MarkReadBody } from "@/shared/contracts/notifications";

const A = "11111111-1111-4111-8111-111111111111";
const R = "22222222-2222-4222-8222-222222222222";
const Q = "33333333-3333-4333-8333-333333333333";
const row = (id: number, kind: string, payload: unknown, read = false): NotificationRow => ({ id, kind, payload, created_at: "2026-12-23T10:00:00Z", read_at: read ? "2026-12-23T11:00:00Z" : null });
const found: Lookup = {
  assignments: new Map([[A, { title: "HW3", courseNameHe: "אלגוריתמים", courseNameEn: "Algorithms" }]]),
  requests: new Map([[R, "Dark mode"]]),
  questions: new Map([[Q, { promptHe: "שאלה", promptEn: null }]]),
};
const nothing: Lookup = { assignments: new Map(), requests: new Map(), questions: new Map() };
const moved = { assignmentId: A, from: "2026-12-20T21:59:00+00:00", to: "2026-12-24T21:59:00+00:00" };

describe("buildNotifications", () => {
  it("fills in each kind", () => {
    const out = buildNotifications([row(3, "deadline_moved", moved), row(2, "request_status", { requestId: R, status: "planned" }, true), row(1, "question", { questionId: Q })], found);
    expect(out).toEqual([
      { id: 3, kind: "deadline_moved", createdAt: "2026-12-23T10:00:00Z", read: false, ...moved, title: "HW3", courseNameHe: "אלגוריתמים", courseNameEn: "Algorithms" },
      { id: 2, kind: "request_status", createdAt: "2026-12-23T10:00:00Z", read: true, requestId: R, title: "Dark mode", status: "planned" },
      { id: 1, kind: "question", createdAt: "2026-12-23T10:00:00Z", read: false, questionId: Q, promptHe: "שאלה", promptEn: null },
    ]);
  });
  it("drops rows whose subject is gone, hidden or closed", () => {
    expect(buildNotifications([row(3, "deadline_moved", moved), row(2, "request_status", { requestId: R, status: "done" }), row(1, "question", { questionId: Q })], nothing)).toEqual([]);
  });
  it("drops unknown kinds and broken payloads", () => {
    const bad = [row(1, "test", {}), row(2, "question", null), row(3, "question", { questionId: "x" }), row(4, "request_status", { requestId: R, status: "pending" }), row(5, "deadline_moved", { ...moved, to: null })];
    expect(buildNotifications(bad, found)).toEqual([]);
  });
  it("a payload can't change a row's kind", () => {
    expect(buildNotifications([row(1, "test", { kind: "question", questionId: Q })], found)).toEqual([]);
  });
  it("shows at most 30", () => {
    expect(buildNotifications(Array.from({ length: 50 }, (_, i) => row(i + 1, "question", { questionId: Q })), found)).toHaveLength(30);
  });
});

it("marks some or all, never both", () => {
  expect(MarkReadBody.safeParse({ ids: [1] }).success).toBe(true);
  expect(MarkReadBody.safeParse({ upToId: 5 }).success).toBe(true);
  for (const bad of [{}, { ids: [] }, { ids: [1], upToId: 1 }, { upToId: 0 }]) expect(MarkReadBody.safeParse(bad).success).toBe(false);
});
