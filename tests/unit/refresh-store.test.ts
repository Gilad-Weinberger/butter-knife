import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { END_MS, TICK_MS, useRefresh } from "@/lib/stores/refresh";

const s = () => useRefresh.getState();

describe("reload store", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
  });

  it("does not start twice, or with nothing to do", () => {
    expect(s().start([])).toBe(false);
    expect(s().phase).toBe("idle");
    expect(s().start(["moodle"])).toBe(true);
    expect(s().start(["grpp"])).toBe(false);
    expect(s().steps).toEqual([{ tool: "moodle", state: "running" }]);
    s().end(true);
    expect(s().start(["grpp"])).toBe(false); // still closing
  });

  it("keeps the tick for a moment, then shows the next unfinished tool", () => {
    s().start(["moodle", "moodle", "grpp", "webwork"]);
    s().finish(0, true);
    vi.advanceTimersByTime(TICK_MS);
    expect(s().rows).toEqual(["moodle"]); // its second step still runs
    s().finish(2, true); // grades.cs finishes while Moodle shows: skipped
    s().finish(1, true);
    expect(s().rows).toEqual(["moodle"]);
    vi.advanceTimersByTime(TICK_MS);
    expect(s().rows).toEqual(["moodle", "webwork"]);
    s().finish(3, true);
    s().end(true);
    vi.advanceTimersByTime(TICK_MS);
    expect(s().rows).toEqual(["moodle", "webwork", "upToDate"]);
    vi.advanceTimersByTime(END_MS);
    expect(s()).toMatchObject({ phase: "idle", rows: [], steps: [] });
  });

  it("two steps ending together move the list once", () => {
    s().start(["moodle", "moodle", "grpp"]);
    s().finish(0, true);
    s().finish(1, true);
    vi.advanceTimersByTime(TICK_MS);
    expect(s().rows).toEqual(["moodle", "grpp"]);
    s().end(true);
  });

  it("after a failure nothing says up to date, nothing keeps loading, and it closes", () => {
    s().start(["moodle", "grpp"]);
    s().finish(0, false);
    s().end(false);
    expect(s().steps.map((x) => x.state)).toEqual(["failed", "failed"]);
    vi.advanceTimersByTime(TICK_MS);
    expect(s().rows).toEqual(["moodle"]);
    vi.advanceTimersByTime(END_MS);
    expect(s().phase).toBe("idle");
  });
});
