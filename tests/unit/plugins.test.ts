import { describe, expect, it } from "vitest";
import { fixHref, parseSettingsHash, pluginFeeds, pluginOfFeed, pluginState } from "@/shared/domain/plugins";

const S = "202601";
const feed = (kind: Parameters<typeof pluginOfFeed>[0]["kind"], status: Parameters<typeof pluginOfFeed>[0]["status"] = "ok", semester: string | null = S) => ({ kind, status, semester });

describe("pluginState", () => {
  it("is available without feeds this semester", () => {
    expect(pluginState("moodle", [], S)).toBe("available");
    expect(pluginState("moodle", [feed("moodle", "ok", "202503"), feed("grpp")], S)).toBe("available");
  });
  it("takes the worst of a plugin's feeds", () => {
    expect(pluginState("moodle", [feed("moodle"), feed("moodle_ws")], S)).toBe("ok");
    expect(pluginState("moodle", [feed("moodle"), feed("moodle_ws", "degraded")], S)).toBe("attention");
    expect(pluginState("moodle", [feed("moodle", "degraded"), feed("moodle_ws", "expired")], S)).toBe("broken");
    expect(pluginState("webwork", [feed("extension", "disabled")], S)).toBe("attention");
  });
  it("groups both Moodle feeds and leaves the rest out", () => {
    const feeds = [feed("moodle"), feed("moodle_ws"), feed("extension"), feed("ics")];
    expect(pluginFeeds("moodle", feeds, S).map((f) => f.kind)).toEqual(["moodle", "moodle_ws"]);
    expect(pluginOfFeed(feed("ics"), S)).toBeNull();
    expect(pluginOfFeed(feed("moodle", "ok", null), S)).toBeNull();
  });
});

describe("fixHref", () => {
  it("opens the plugin when only one has a problem", () => {
    expect(fixHref([feed("moodle", "broken"), feed("moodle_ws", "expired")], S)).toBe("/app/settings#plugins/moodle");
  });
  it("opens the list for several plugins or a feed outside them", () => {
    expect(fixHref([feed("moodle", "broken"), feed("grpp", "expired")], S)).toBe("/app/settings#plugins");
    expect(fixHref([feed("moodle", "broken", "202503")], S)).toBe("/app/settings#plugins");
  });
});

describe("parseSettingsHash", () => {
  it.each([
    ["", "account", null],
    ["#nope", "account", null],
    ["courses", "courses", null],
    ["courses/moodle", "courses", null],
    ["plugins", "plugins", null],
    ["#plugins/grpp", "plugins", "grpp"],
    ["plugins/nope", "plugins", null],
    ["feeds", "plugins", null],
    ["status", "plugins", "moodle"],
  ])("%s → %s, %s", (hash, section, plugin) => {
    expect(parseSettingsHash(hash)).toEqual({ section, plugin });
  });
});
