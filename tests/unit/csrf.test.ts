import { describe, expect, it } from "vitest";
import { assertSameOrigin } from "@/server/http/csrf";
import { LOCAL_EXTENSION_ID } from "@/shared/extension-ids";

const APP = "http://localhost:3000";
const EXT = `chrome-extension://${LOCAL_EXTENSION_ID}`;
const post = (headers: Record<string, string>) => new Request(`${APP}/api/v1/webwork/import`, { method: "POST", headers });
const code = (fn: () => void) => {
  try {
    fn();
    return "ok";
  } catch (e) {
    return (e as { code?: string }).code;
  }
};

describe("assertSameOrigin", () => {
  it("accepts our own origin with the header", () => {
    expect(code(() => assertSameOrigin(post({ "x-cfpp": "1", origin: APP }), APP))).toBe("ok");
    expect(code(() => assertSameOrigin(post({ origin: APP }), APP))).toBe("csrf");
  });

  it("rejects every extension, ours included: it never syncs by itself", () => {
    expect(code(() => assertSameOrigin(post({ "x-cfpp": "1", origin: EXT }), APP))).toBe("csrf");
    expect(code(() => assertSameOrigin(post({ "x-cfpp": "1", origin: `chrome-extension://${"a".repeat(32)}` }), APP))).toBe("csrf");
  });
});
