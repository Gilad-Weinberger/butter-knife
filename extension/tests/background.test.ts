import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseRequest } from "../lib/capture";

/** The privacy policy promises this: the extension works only when the app asks, and keeps nothing. */
describe("no background activity", () => {
  const src = readFileSync(new URL("../entrypoints/background.ts", import.meta.url), "utf8");
  const config = readFileSync(new URL("../wxt.config.ts", import.meta.url), "utf8");
  it("creates no timers", () => {
    expect(src).not.toMatch(/alarms|setInterval|onStartup/);
    expect(config).not.toMatch(/"alarms"/);
  });
  it("stores nothing on the computer", () => {
    expect(src).not.toMatch(/storage\.local\.set/);
  });
  it("no longer takes a sync schedule from the app", () => {
    expect(parseRequest({ type: "config.set", semester: "202601", gradescope: true })).toBeNull();
  });
});
