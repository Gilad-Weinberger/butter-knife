import { describe, expect, it } from "vitest";
import { safeNext } from "@/server/auth/redirects";

describe("safeNext (open-redirect guard)", () => {
  it("keeps same-site paths", () => {
    expect(safeNext("/app/a/123?x=1")).toBe("/app/a/123?x=1");
  });
  it("rejects absolute, protocol-relative, backslash and API targets", () => {
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "/api/auth/logout", "app", null, undefined, ""]) {
      expect(safeNext(bad)).toBe("/app");
    }
  });
});
