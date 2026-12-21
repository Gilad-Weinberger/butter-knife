import { describe, expect, it } from "vitest";
import { applyCoupling, clampProgress, isOpen, statusForProgress } from "@/shared/domain/status";

describe("status coupling (FR-STATUS)", () => {
  it("progress above 0 while Not started → In progress", () => {
    const r = applyCoupling({ status: "not_started", progress: 0 }, { progress: 20 });
    expect(r).toMatchObject({ status: "in_progress", progress: 20, coupled: ["status"] });
  });
  it("Submitted → progress 100", () => {
    const r = applyCoupling({ status: "in_progress", progress: 40 }, { status: "submitted" });
    expect(r).toMatchObject({ status: "submitted", progress: 100, coupled: ["progress"] });
  });
  it("Final touches below 90 → suggests 90, does not apply it", () => {
    const r = applyCoupling({ status: "in_progress", progress: 50 }, { status: "final_touches" });
    expect(r.progress).toBe(50);
    expect(r.suggestions).toEqual([{ field: "progress", value: 90 }]);
  });
  it("progress 100 → Submitted", () => {
    const r = applyCoupling({ status: "in_progress", progress: 80 }, { progress: 100 });
    expect(r).toMatchObject({ status: "submitted", progress: 100, coupled: ["status"], suggestions: [] });
  });
  it("progress 0 → Not started", () => {
    const r = applyCoupling({ status: "stuck", progress: 40 }, { progress: 0 });
    expect(r).toMatchObject({ status: "not_started", progress: 0, coupled: ["status"] });
  });
  it("progress below 100 while Submitted → In progress", () => {
    const r = applyCoupling({ status: "submitted", progress: 100 }, { progress: 60 });
    expect(r).toMatchObject({ status: "in_progress", progress: 60, coupled: ["status"] });
  });
  it("progress 90–99 → Final touches", () => {
    expect(applyCoupling({ status: "in_progress", progress: 50 }, { progress: 90 })).toMatchObject({ status: "final_touches", coupled: ["status"] });
    expect(applyCoupling({ status: "stuck", progress: 50 }, { progress: 95 })).toMatchObject({ status: "final_touches", coupled: ["status"] });
  });
  it("progress 1–89 → In progress, keeping Stuck", () => {
    expect(applyCoupling({ status: "stuck", progress: 30 }, { progress: 50 })).toMatchObject({ status: "stuck", coupled: [] });
    expect(applyCoupling({ status: "final_touches", progress: 90 }, { progress: 85 })).toMatchObject({ status: "in_progress", coupled: ["status"] });
  });
  it("Not started → progress 0", () => {
    const r = applyCoupling({ status: "in_progress", progress: 40 }, { status: "not_started" });
    expect(r).toMatchObject({ status: "not_started", progress: 0, coupled: ["progress"] });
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

describe("ignored", () => {
  it("is neither open nor submitted, and keeps its progress", () => {
    expect(isOpen("ignored")).toBe(false);
    expect(isOpen("submitted")).toBe(false);
    expect(isOpen("stuck")).toBe(true);
    const r = applyCoupling({ status: "in_progress", progress: 40 }, { status: "ignored" });
    expect(r).toMatchObject({ status: "ignored", progress: 40, coupled: [] });
  });
  it("restores to the status its progress implies", () => {
    expect(statusForProgress(0, "in_progress")).toBe("not_started");
    expect(statusForProgress(40, "in_progress")).toBe("in_progress");
    expect(statusForProgress(95, "in_progress")).toBe("final_touches");
    expect(statusForProgress(100, "in_progress")).toBe("submitted");
  });
});
