import { beforeEach, describe, expect, it, vi } from "vitest";
import { redirectKind } from "@/shared/domain/oauth-clients";
import type { Session } from "@/server/auth/session";

vi.mock("@/server/env", () => ({ env: () => ({ SUPABASE_URL: "https://ref.supabase.test", SUPABASE_PUBLISHABLE_KEY: "pk" }) }));
const { decideAuthorization, getAuthorization, listGrants, revokeGrant } = await import("@/server/services/oauth.service");

const CLAUDE = "https://claude.ai/api/mcp/auth_callback";
const session = { userId: "u", email: "noa@dev.cfpp.local", accessToken: "t", db: {} } as unknown as Session;
const ID = "abcdefgh12345678";
const details = (redirect_uri: string, name = "Claude") => ({ authorization_id: ID, redirect_uri, client: { id: "33333333-3333-4333-8333-333333333333", name } });

const calls: Array<{ method: string; url: string; body?: string }> = [];
let answers: Array<[number, unknown]> = [];
beforeEach(() => {
  calls.length = 0;
  answers = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ method: init.method!, url, body: init.body as string | undefined });
    const [status, json] = answers.shift()!;
    return new Response(json === null ? null : JSON.stringify(json), { status });
  });
});

describe("redirectKind", () => {
  it("allows Claude and apps on this computer", () => {
    expect(redirectKind(CLAUDE)).toBe("claude");
    expect(redirectKind(`${CLAUDE}?code=1&state=2`)).toBe("claude");
    expect(redirectKind("http://localhost:54212/callback")).toBe("local");
    expect(redirectKind("http://127.0.0.1:3118/callback?code=1")).toBe("local");
  });
  it.each([
    "https://claude.ai.evil.com/api/mcp/auth_callback",
    "https://evil.com/api/mcp/auth_callback",
    "https://claude.ai@evil.com/api/mcp/auth_callback",
    "https://user@claude.ai/api/mcp/auth_callback",
    "http://claude.ai/api/mcp/auth_callback",
    "https://claude.ai:8443/api/mcp/auth_callback",
    "https://claude.ai/api/mcp/auth_callback/../../../evil",
    "https://claude.ai/redirect?to=https://evil.com",
    "http://localhost.evil.com/callback",
    "http://localhost:3000/api/auth/logout",
    "https://localhost/callback",
    "http://192.168.1.5/callback",
    "javascript:alert(1)",
    "claude://callback",
    "",
  ])("refuses %s", (uri) => expect(redirectKind(uri)).toBeNull());
});

describe("approving", () => {
  it("shows who is asking and where the approval goes", async () => {
    answers = [[200, details("http://localhost:1234/callback", "Claude\n\u202eCode" + "x".repeat(100))]];
    const r = await getAuthorization(session, ID);
    expect(r).toMatchObject({ kind: "consent", redirectHost: "localhost:1234", local: true, email: session.email });
    if (r.kind === "consent") {
      expect(r.appName).toMatch(/^Claude Code/);
      expect(r.appName.length).toBeLessThanOrEqual(60);
    }
  });
  it("never approves an app that isn't allowed, even when asked to directly", async () => {
    answers = [[200, details("https://evil.com/cb")]];
    await expect(decideAuthorization(session, ID, true)).rejects.toMatchObject({ code: "forbidden" });
    expect(calls.map((c) => c.method)).toEqual(["GET"]);
  });
  it("never follows an answer to somewhere else", async () => {
    answers = [[200, details(CLAUDE)], [200, { redirect_url: "https://evil.com/?code=1" }]];
    await expect(decideAuthorization(session, ID, true)).rejects.toMatchObject({ code: "forbidden" });
    answers = [[200, { redirect_url: "https://evil.com/?code=1" }]];
    await expect(getAuthorization(session, ID)).rejects.toMatchObject({ code: "forbidden" });
  });
  it.each([
    [true, "approve"],
    [false, "deny"],
  ])("sends the decision (%s)", async (approve, action) => {
    answers = [[200, details(CLAUDE)], [200, { redirect_url: `${CLAUDE}?x=1` }]];
    expect(await decideAuthorization(session, ID, approve)).toEqual({ redirectUrl: `${CLAUDE}?x=1` });
    expect(JSON.parse(calls[1]!.body!)).toEqual({ action });
  });
  it("expired, malformed and broken requests", async () => {
    answers = [[404, { msg: "x" }]];
    await expect(getAuthorization(session, ID)).rejects.toMatchObject({ code: "not_found" });
    await expect(getAuthorization(session, "../user")).rejects.toMatchObject({ code: "not_found" });
    expect(calls).toHaveLength(1);
    answers = [[200, { odd: true }]];
    await expect(getAuthorization(session, ID)).rejects.toMatchObject({ code: "upstream_error" });
  });
});

describe("connections", () => {
  it("lists them, and is empty while the OAuth server is off", async () => {
    answers = [[200, [{ client: { id: "33333333-3333-4333-8333-333333333333", name: "Claude" }, scopes: ["email"], granted_at: "2026-12-23T10:00:00Z" }]], [404, null], [500, null]];
    expect(await listGrants(session)).toEqual([{ clientId: "33333333-3333-4333-8333-333333333333", appName: "Claude", grantedAt: "2026-12-23T10:00:00Z" }]);
    expect(await listGrants(session)).toEqual([]);
    await expect(listGrants(session)).rejects.toMatchObject({ code: "upstream_error" });
  });
  it("disconnects", async () => {
    answers = [[204, null]];
    await revokeGrant(session, "33333333-3333-4333-8333-333333333333");
    expect(calls[0]).toMatchObject({ method: "DELETE", url: expect.stringContaining("client_id=33333333-") });
  });
});
