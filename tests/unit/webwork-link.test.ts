import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/env", () => ({ appOrigin: () => "http://localhost:3000", isDev: () => false, env: () => ({}) }));
vi.mock("@/server/db/admin", () => ({ adminDb: () => { throw new Error("no db in unit tests"); } }));

const { toWebworkItems, webworkLaunchUrl } = await import("@/server/ingest/webwork");

describe("WebWork set links", () => {
  it("keeps only Moodle LTI launch links, normalized to the course module id", () => {
    expect(webworkLaunchUrl("https://moodle26.technion.ac.il/mod/lti/launch.php?id=123&x=1#a")).toBe("https://moodle26.technion.ac.il/mod/lti/launch.php?id=123");
    expect(webworkLaunchUrl(undefined)).toBeNull();
    expect(webworkLaunchUrl("not a url")).toBeNull();
    expect(webworkLaunchUrl("http://moodle26.technion.ac.il/mod/lti/launch.php?id=123")).toBeNull();
    expect(webworkLaunchUrl("https://evil.example/mod/lti/launch.php?id=123")).toBeNull();
    expect(webworkLaunchUrl("https://moodle26.technion.ac.il.evil.example/mod/lti/launch.php?id=123")).toBeNull();
    expect(webworkLaunchUrl("https://moodle26.technion.ac.il/mod/lti/view.php?id=123")).toBeNull();
    expect(webworkLaunchUrl("https://moodle26.technion.ac.il/mod/lti/launch.php?id=12a")).toBeNull();
  });

  it("allows the dev fixture only when asked", () => {
    const raw = "http://localhost:4010/mod/lti/launch.php?id=7";
    expect(webworkLaunchUrl(raw)).toBeNull();
    expect(webworkLaunchUrl(raw, { allowDevFixtures: true })).toBe("http://localhost:4010/mod/lti/launch.php?id=7");
  });

  it("gives every set of a course its launch link", () => {
    const items = toWebworkItems({
      semester: "202601",
      courses: [
        { courseNumber: "104031", courseName: "Infi", launchUrl: "https://moodle26.technion.ac.il/mod/lti/launch.php?id=5", sets: [{ name: "Set 1", opensLocal: null, dueLocal: "2026-12-22T23:59" }, { name: "Set 2", opensLocal: null, dueLocal: "2026-12-29T23:59" }] },
        { courseNumber: "104166", courseName: "Algebra", sets: [{ name: "HW", opensLocal: null, dueLocal: "2026-12-22T23:59" }] },
      ],
    });
    expect(items.map((i) => i.url)).toEqual(["https://moodle26.technion.ac.il/mod/lti/launch.php?id=5", "https://moodle26.technion.ac.il/mod/lti/launch.php?id=5", null]);
  });
});
