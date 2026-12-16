import { describe, expect, it } from "vitest";
import { applyCoupling, clampProgress } from "@/shared/domain/status";

describe("status coupling (FR-STATUS)", () => {
  it("progress above 0 while Not started → In progress", () => {
    const r = applyCoupling({ status: "not_started", progress: 0 }, { progress: 20 });
    expect(r).toMatchObject({ status: "in_progress", progress: 20, coupled: ["status"] });
  });
  it("Submitted → progress 100", () => {
    const r = applyCoupling({ status: "in_progress", progress: 40 }, { status: "submitted" });
    expect(r).toMatchObject({ status: "submitted", progress: 100, coupled: ["progress"] });
  });
  it("Final touches below 75 → suggests 90, does not apply it", () => {
    const r = applyCoupling({ status: "in_progress", progress: 50 }, { status: "final_touches" });
    expect(r.progress).toBe(50);
    expect(r.suggestions).toEqual([{ field: "progress", value: 90 }]);
  });
  it("100% → suggests Final touches, never auto-Submitted", () => {
    const r = applyCoupling({ status: "in_progress", progress: 80 }, { progress: 100 });
    expect(r.status).toBe("in_progress");
    expect(r.suggestions).toEqual([{ field: "status", value: "final_touches" }]);
  });
  it("explicit status and progress together are respected", () => {
    const r = applyCoupling({ status: "not_started", progress: 0 }, { status: "stuck", progress: 30 });
    expect(r).toMatchObject({ status: "stuck", progress: 30, coupled: [] });
  });
  it("clamps progress", () => {
    expect(clampProgress(140)).toBe(100);
    expect(clampProgress(-3)).toBe(0);
    expect(clampProgress(Number.NaN)).toBe(0);
    expect(clampProgress(33.6)).toBe(34);
  });
});
