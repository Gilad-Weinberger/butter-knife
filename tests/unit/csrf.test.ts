import { describe, expect, it } from "vitest";
import { assertSameOrigin } from "@/server/http/csrf";
import { LOCAL_EXTENSION_ID, extensionOrigins } from "@/shared/extension-ids";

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

describe("assertSameOrigin with the extension", () => {
  it("accepts the extension's origin only on routes that opt in", () => {
    expect(code(() => assertSameOrigin(post({ "x-cfpp": "1", origin: EXT }), APP, [EXT]))).toBe("ok");
    expect(code(() => assertSameOrigin(post({ "x-cfpp": "1", origin: EXT }), APP))).toBe("csrf");
  });

  it("still requires the header", () => {
    expect(code(() => assertSameOrigin(post({ origin: EXT }), APP, [EXT]))).toBe("csrf");
  });

  it("rejects any other extension", () => {
    expect(code(() => assertSameOrigin(post({ "x-cfpp": "1", origin: `chrome-extension://${"a".repeat(32)}` }), APP, [EXT]))).toBe("csrf");
  });
});

describe("extensionOrigins", () => {
  it("includes the local build outside production only", () => {
    expect(extensionOrigins(false)).toContain(EXT);
    expect(extensionOrigins(true)).not.toContain(EXT);
  });
});
