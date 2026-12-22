import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@/server/auth/session";

const listWebworkTools = vi.fn(async (_user: string, semester: string) => ({ semester, connected: true, tools: [] }));
const importWebwork = vi.fn(async () => ({ sets: 3, courses: 1 }));
let prefs: { disabledPlugins?: string[] } = {};
vi.mock("@/server/ingest/webwork", () => ({ listWebworkTools, importWebwork }));
vi.mock("@/server/services/me.service", () => ({ getMe: async () => ({ prefs }) }));
vi.mock("@/server/services/semester-scope", () => ({ resolveSemester: async (_s: unknown, explicit?: string) => explicit ?? "202601" }));

const { webworkImport, webworkTools } = await import("@/server/services/webwork.service");
const session = { userId: "u" } as Session;
const body = { semester: "202601", courses: [] };

describe("WeBWorK disconnected in Settings", () => {
  beforeEach(() => {
    prefs = {};
    vi.clearAllMocks();
  });
  it("lists and stores nothing while it is off", async () => {
    prefs = { disabledPlugins: ["webwork"] };
    expect(await webworkTools(session, "202601")).toEqual({ semester: "202601", connected: true, tools: [] });
    expect(await webworkImport(session, body)).toEqual({ sets: 0, courses: 0 });
    expect(listWebworkTools).not.toHaveBeenCalled();
    expect(importWebwork).not.toHaveBeenCalled();
  });
  it("works as usual otherwise", async () => {
    await webworkTools(session, "202601");
    expect(await webworkImport(session, body)).toEqual({ sets: 3, courses: 1 });
    expect(listWebworkTools).toHaveBeenCalledWith("u", "202601");
  });
});
