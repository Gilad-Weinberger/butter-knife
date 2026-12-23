import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const session = { userId: "11111111-1111-4111-8111-111111111111", email: "noa@dev.cfpp.local", accessToken: "t", db: {} };
let signedIn = true;

vi.mock("@/server/auth/session", () => ({
  resolveSession: vi.fn(async () => ({ session: signedIn ? session : null, setCookies: [] })),
}));
vi.mock("@/server/env", () => ({ appOrigin: () => "http://localhost:3000" }));
vi.mock("@/server/http/rate-limit", () => ({ enforceRateLimit: vi.fn(), clientIp: () => "127.0.0.1" }));
vi.mock("@/server/http/idempotency", () => ({ findIdempotent: vi.fn(), storeIdempotent: vi.fn(), parseIdempotencyKey: () => null }));

const { route } = await import("@/server/http/route");
const { reply } = await import("@/server/http/respond");
const { AppError } = await import("@/server/http/errors");

const ok = { "x-cfpp": "1", origin: "http://localhost:3000", "content-type": "application/json" };
const req = (method: string, headers: Record<string, string> = {}, body?: string) =>
  new Request("http://localhost:3000/api/v1/x", { method, headers, body });

const echo = route({ body: z.object({ n: z.number().int() }) }, async ({ body }) => reply({ doubled: body.n * 2 }));

describe("route() wrapper", () => {
  beforeEach(() => {
    signedIn = true;
  });

  it("returns the {data, meta} envelope", async () => {
    const res = await echo(req("POST", ok, JSON.stringify({ n: 2 })));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data).toEqual({ doubled: 4 });
    expect(json.meta.requestId).toMatch(/[0-9a-f-]{36}/);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("a page that closes while sending is not a server error", async () => {
    const cut = req("POST", ok, "{}");
    cut.text = async () => Promise.reject(new Error("aborted"));
    const res = await echo(cut);
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("invalid_request");
  });

  it("blocks mutations without X-CFPP (403 csrf)", async () => {
    const res = await echo(req("POST", { origin: "http://localhost:3000", "content-type": "application/json" }, "{}"));
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("csrf");
  });

  it("blocks a cross-origin Origin", async () => {
    const res = await echo(req("POST", { ...ok, origin: "https://evil.example" }, "{}"));
    expect((await res.json()).error.code).toBe("csrf");
  });

  it("accepts Sec-Fetch-Site same-origin when Origin is absent", async () => {
    const res = await echo(req("POST", { "x-cfpp": "1", "sec-fetch-site": "same-origin", "content-type": "application/json" }, JSON.stringify({ n: 1 })));
    expect(res.status).toBe(200);
  });

  it("401 without a session", async () => {
    signedIn = false;
    const res = await echo(req("POST", ok, JSON.stringify({ n: 1 })));
    expect(res.status).toBe(401);
  });

  it("422 with field errors on invalid bodies", async () => {
    const res = await echo(req("POST", ok, JSON.stringify({ n: "x" })));
    expect(res.status).toBe(422);
    expect((await res.json()).error.details.fieldErrors.n).toBeDefined();
  });

  it("400 on malformed JSON, 415 on wrong content type, 413 when too large", async () => {
    expect((await echo(req("POST", ok, "{nope"))).status).toBe(400);
    expect((await echo(req("POST", { ...ok, "content-type": "text/plain" }, "{}"))).status).toBe(415);
    const big = route({ body: z.object({}).loose(), maxBytes: 10 }, async () => reply(null));
    expect((await big(req("POST", ok, JSON.stringify({ a: "0123456789" })))).status).toBe(413);
  });

  it("maps AppError codes and hides unexpected errors", async () => {
    const nf = route({}, async () => {
      throw new AppError("not_found");
    });
    expect((await nf(req("GET"))).status).toBe(404);
    const boom = route({}, async () => {
      throw new Error("secret detail");
    });
    const res = await boom(req("GET"));
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("secret detail");
  });

  it("GET needs no CSRF header", async () => {
    const get = route({}, async () => reply({ ok: true }));
    expect((await get(req("GET"))).status).toBe(200);
  });
});
