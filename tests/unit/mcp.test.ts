import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The whole path of a request from Claude: real tokens and signature checks, the real route,
 * limits and MCP library, against a fake Supabase and fake services.
 */
const APP = "http://localhost:3000";
const SUPABASE = "https://ref.supabase.test";
const USER = "11111111-1111-4111-8111-111111111111";
const ITEM = "22222222-2222-4222-8222-222222222222";

const db = vi.hoisted(() => ({
  active: true as boolean | null,
  hits: new Map<string, number>(),
  counterDown: false,
  hasKey: true,
  paused: false as unknown,
  jwksFetches: 0,
  refreshed: "",
}));
const planning = vi.hoisted(() => ({
  listItems: vi.fn(),
  getItem: vi.fn(),
  getNotes: vi.fn(),
  putNotes: vi.fn(),
  patchState: vi.fn(),
  createTask: vi.fn(),
  patchTask: vi.fn(),
  suggestSlots: vi.fn(),
}));
const blocks = vi.hoisted(() => ({ createBlock: vi.fn(), patchBlock: vi.fn() }));
const calendar = vi.hoisted(() => ({ getCalendar: vi.fn() }));

vi.mock("@/server/env", () => ({
  env: () => ({ SUPABASE_URL: SUPABASE, SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_test_test" }),
  appOrigin: () => APP,
}));
vi.mock("@/server/db/user-client", async (original) => ({
  ...(await original<object>()),
  createUserClient: () => ({ rpc: async () => (db.active === null ? { data: null, error: { code: "XX000" } } : { data: db.active, error: null }) }),
}));
vi.mock("@/server/db/admin", () => ({
  hasAdminKey: () => db.hasKey,
  adminDb: () => ({
    rpc: async (_: string, a: { p_key: string; p_max: number }) => {
      if (db.counterDown) return { data: null, error: { code: "57014" } };
      const n = (db.hits.get(a.p_key) ?? 0) + 1;
      db.hits.set(a.p_key, n);
      return { data: { allowed: n <= a.p_max, remaining: 0, retryAfter: 42 }, error: null };
    },
  }),
}));
vi.mock("@/server/services/config.service", () => ({ getConfig: async () => db.paused }));
vi.mock("@/server/services/planning.service", () => planning);
vi.mock("@/server/services/blocks.service", () => blocks);
vi.mock("@/server/services/calendar.service", () => calendar);
vi.mock("@/server/services/courses.service", () => ({ listEnrollments: vi.fn(async () => []) }));
vi.mock("@/server/services/semester-scope", () => ({ resolveSemester: vi.fn(async () => "202601") }));

const mcp = await import("@/app/api/mcp/route");
const metadata = await import("@/app/api/mcp/metadata/route");
const { route } = await import("@/server/http/route");
const { reply } = await import("@/server/http/respond");
const { AppError } = await import("@/server/http/errors");
const limits = await import("@/server/mcp/limits");

// Tokens ----------------------------------------------------------------------------------
const b64 = (v: unknown) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
let good: CryptoKeyPair;
let evil: CryptoKeyPair;
const nowS = () => Math.floor(Date.now() / 1000);

async function token(claims: Record<string, unknown> = {}, opts: { header?: Record<string, unknown>; key?: CryptoKey } = {}) {
  const head = b64({ alg: "ES256", typ: "JWT", kid: "k1", ...opts.header });
  const body = b64({
    sub: USER,
    role: "authenticated",
    aud: "authenticated",
    iss: `${SUPABASE}/auth/v1`,
    exp: nowS() + 3600,
    email: "noa@dev.cfpp.local",
    client_id: "33333333-3333-4333-8333-333333333333",
    session_id: "44444444-4444-4444-8444-444444444444",
    ...claims,
  });
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, opts.key ?? good.privateKey, Buffer.from(`${head}.${body}`));
  return `${head}.${body}.${Buffer.from(sig).toString("base64url")}`;
}

beforeAll(async () => {
  const make = () => crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  [good, evil] = await Promise.all([make(), make()]);
  const jwk = { ...(await crypto.subtle.exportKey("jwk", good.publicKey)), kid: "k1", alg: "ES256" };
  vi.stubGlobal("fetch", async (url: string | URL) => {
    if (String(url).endsWith("/jwks.json")) {
      db.jwksFetches++;
      await new Promise((r) => setTimeout(r, 20));
      return Response.json({ keys: [jwk] });
    }
    if (String(url).includes("grant_type=refresh_token")) {
      return Response.json({ access_token: db.refreshed, refresh_token: "r2", token_type: "bearer", expires_in: 3600, user: { id: USER, email: "noa@dev.cfpp.local" } });
    }
    return Response.json({ message: "no" }, { status: 401 });
  });
});

beforeEach(() => {
  Object.assign(db, { active: true, counterDown: false, hasKey: true, paused: false });
  db.hits.clear();
  vi.clearAllMocks();
  planning.listItems.mockResolvedValue({ items: [], focus: [] });
});

// Requests --------------------------------------------------------------------------------
const rpc = (method: string, params?: unknown) => ({ jsonrpc: "2.0", id: 1, method, params });
const post = (auth: string | null, body: unknown = rpc("tools/list"), headers: Record<string, string> = {}) =>
  mcp.POST(
    new Request(`${APP}/api/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(auth ? { authorization: auth } : {}), ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

async function connect(claims: Record<string, unknown> = {}) {
  const bearer = `Bearer ${await token(claims)}`;
  const client = new Client({ name: "test", version: "1" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${APP}/api/mcp`), {
      requestInit: { headers: { authorization: bearer } },
      fetch: async (url, init) => {
        const req = new Request(url, init);
        return req.method === "GET" ? mcp.GET(req) : req.method === "DELETE" ? mcp.DELETE(req) : mcp.POST(req);
      },
    }),
  );
  db.hits.clear();
  return client;
}
type Result = { isError?: boolean; content: Array<{ type: string; text?: string }> };
const call = async (client: Client, name: string, args: Record<string, unknown> = {}) => {
  const r = (await client.callTool({ name, arguments: args })) as Result;
  const text = r.content[0]?.text ?? "";
  return { isError: r.isError === true, text, json: () => JSON.parse(text) };
};

const item = (over: Record<string, unknown> = {}) => ({
  kind: "assignment", id: ITEM, title: "HW1", course: { id: ITEM, number: "234114", nameHe: "מבוא", nameEn: "Intro CS", colorIndex: 0 }, source: "moodle",
  dueAt: "2026-12-28T21:59:00Z", canonicalDueAt: null, extended: false, opensAt: null, url: null, status: "in_progress", progress: 30, progressSynced: false,
  successRate: null, version: 1, isNew: false, movedAt: null, removed: false, plannedMinutes: 0, estimateHours: null, parts: [], ...over,
});

describe("who gets in", () => {
  it("requests that arrive together right after a start all get in, with one key lookup", async () => {
    const auth = `Bearer ${await token()}`;
    const all = await Promise.all(Array.from({ length: 5 }, () => post(auth)));
    expect(all.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    expect(db.jwksFetches).toBe(1);
  });

  it("accepts a valid app token", async () => {
    expect((await post(`Bearer ${await token()}`)).status).toBe(200);
  });

  it("refuses everything else, and says where to sign in", async () => {
    const t = await token();
    const cases: Record<string, string | null> = {
      missing: null,
      "no scheme": t,
      basic: `Basic ${t}`,
      malformed: "Bearer abc",
      "extra parts": `Bearer ${t} x`,
      oversized: `Bearer ${t}${"A".repeat(5000)}`,
      expired: `Bearer ${await token({ exp: nowS() - 10 })}`,
      "wrong issuer": `Bearer ${await token({ iss: "https://evil.example/auth/v1" })}`,
      "wrong audience": `Bearer ${await token({ aud: "other" })}`,
      "service role": `Bearer ${await token({ role: "service_role" })}`,
      "website token": `Bearer ${await token({ client_id: undefined })}`,
      "no session id": `Bearer ${await token({ session_id: undefined })}`,
      "another key": `Bearer ${await token({}, { key: evil.privateKey })}`,
      "unknown key id": `Bearer ${await token({}, { header: { kid: "k9" } })}`,
      "alg none": `Bearer ${b64({ alg: "none" })}.${t.split(".")[1]}.AAAA`,
      "alg HS256": `Bearer ${await token({}, { header: { alg: "HS256" } })}`,
      tampered: `Bearer ${t.split(".")[0]}.${b64({ sub: "someone-else", role: "authenticated" })}.${t.split(".")[2]}`,
    };
    for (const [name, auth] of Object.entries(cases)) {
      const res = await post(auth);
      expect(res.status, name).toBe(401);
      expect(res.headers.get("www-authenticate"), name).toBe(`Bearer resource_metadata="${APP}/api/mcp/metadata", scope="email"`);
    }
    expect(planning.listItems).not.toHaveBeenCalled();
  });

  it("doesn't fetch keys again for every made-up key id", async () => {
    const before = db.jwksFetches;
    for (let i = 0; i < 20; i++) await post(`Bearer ${await token({}, { header: { kid: `x${i}` } })}`);
    expect(db.jwksFetches - before).toBeLessThanOrEqual(1);
  });

  it("ignores cookies", async () => {
    expect((await post(null, undefined, { cookie: `cfpp_at=${await token({ client_id: undefined })}` })).status).toBe(401);
  });

  it("stops at once after Disconnect, and is unavailable when that can't be checked", async () => {
    const auth = `Bearer ${await token()}`;
    db.active = false;
    expect((await post(auth)).status).toBe(401);
    db.active = null;
    expect((await post(auth)).status).toBe(503);
  });

  it("an app token is not a website session", async () => {
    const site = route({}, async () => reply({ ok: true }));
    const get = (t: string) => site(new Request(`${APP}/api/v1/x`, { headers: { cookie: `cfpp_at=${t}` } }));
    expect((await get(await token({ client_id: undefined }))).status).toBe(200);
    expect((await get(await token())).status).toBe(401);
    expect((await site(new Request(`${APP}/api/v1/x`, { headers: { authorization: `Bearer ${await token()}` } }))).status).toBe(401);
  });

  it("an app's refresh token doesn't become a website session", async () => {
    const site = route({}, async () => reply({ ok: true }));
    const get = () => site(new Request(`${APP}/api/v1/x`, { headers: { cookie: "cfpp_rt=whatever" } }));
    db.refreshed = await token({ client_id: undefined });
    expect((await get()).status).toBe(200);
    db.refreshed = await token();
    expect((await get()).status).toBe(401);
  });

  it("publishes where to sign in", async () => {
    const res = await metadata.GET(new Request(`${APP}/api/mcp/metadata`));
    expect(await res.json()).toMatchObject({ resource: `${APP}/api/mcp`, authorization_servers: [`${SUPABASE}/auth/v1`] });
  });
});

describe("limits", () => {
  const count = (name: string, n: number) => db.hits.set(`${name}:u:${USER}`, n);

  it("requests per minute", async () => {
    const auth = `Bearer ${await token()}`;
    count("mcp.req.min", 59);
    expect((await post(auth)).status).toBe(200);
    const res = await post(auth);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("42");
  });

  it.each([
    ["mcp.call.min", 30],
    ["mcp.call.day", 300],
  ])("tool calls: %s", async (name, max) => {
    const c = await connect();
    count(name, max - 1);
    expect((await call(c, "list_assignments")).isError).toBe(false);
    const refused = await call(c, "list_assignments");
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain("limit");
    expect(planning.listItems).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["mcp.write.min", 15],
    ["mcp.write.day", 60],
  ])("changes: %s, while reading still works", async (name, max) => {
    planning.createTask.mockResolvedValue(item({ kind: "task" }));
    const c = await connect();
    count(name, max - 1);
    expect((await call(c, "create_task", { title: "a" })).isError).toBe(false);
    expect((await call(c, "create_task", { title: "b" })).isError).toBe(true);
    expect(planning.createTask).toHaveBeenCalledTimes(1);
    expect((await call(c, "list_assignments")).isError).toBe(false);
  });

  it("two apps share the student's limit", async () => {
    const a = await connect();
    const b = await connect({ client_id: "55555555-5555-4555-8555-555555555555", session_id: "66666666-6666-4666-8666-666666666666" });
    count("mcp.call.min", 29);
    expect((await call(a, "list_assignments")).isError).toBe(false);
    expect((await call(b, "list_assignments")).isError).toBe(true);
  });

  it("no counter, no service", async () => {
    const auth = `Bearer ${await token()}`;
    db.counterDown = true;
    expect((await post(auth)).status).toBe(503);
    db.counterDown = false;
    db.hasKey = false;
    expect((await post(auth)).status).toBe(503);
  });

  it("the off switch stops everyone", async () => {
    db.paused = true;
    expect((await post(`Bearer ${await token()}`)).status).toBe(503);
  });

  it("refuses several messages in one request, and streams", async () => {
    const auth = `Bearer ${await token()}`;
    const one = rpc("tools/call", { name: "list_assignments", arguments: {} });
    expect((await post(auth, [one, one])).status).toBe(400);
    expect((await post(auth, rpc("subscriptions/listen"))).status).toBe(400);
    expect(planning.listItems).not.toHaveBeenCalled();
  });

  it("measures the real body, whatever size was declared", async () => {
    const auth = `Bearer ${await token()}`;
    const big = JSON.stringify({ ...rpc("tools/list"), pad: "x".repeat(limits.MAX_BODY_BYTES) });
    const stream = new ReadableStream({ start: (c) => (c.enqueue(new TextEncoder().encode(big)), c.close()) });
    const res = await mcp.POST(
      new Request(`${APP}/api/mcp`, { method: "POST", headers: { "content-type": "application/json", authorization: auth }, body: stream, duplex: "half" } as RequestInit),
    );
    expect(res.status).toBe(413);
  });

  it("GET and DELETE do nothing", async () => {
    const headers = { authorization: `Bearer ${await token()}`, accept: "text/event-stream" };
    expect((await mcp.GET(new Request(`${APP}/api/mcp`, { headers }))).status).toBe(405);
    expect((await mcp.DELETE(new Request(`${APP}/api/mcp`, { method: "DELETE", headers }))).status).toBe(405);
  });

  it("gives up on a slow tool after ten seconds", async () => {
    const c = await connect();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      let started = () => {};
      const running = new Promise<void>((r) => (started = r));
      planning.listItems.mockImplementation(() => (started(), new Promise(() => {})));
      const pending = call(c, "list_assignments");
      await running;
      await vi.advanceTimersByTimeAsync(limits.TOOL_TIMEOUT_MS);
      expect((await pending).text).toContain("too long");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("tools", () => {
  it("are exactly these eleven, none of which deletes", async () => {
    const { tools } = await (await connect()).listTools();
    const read = ["find_free_time", "get_assignment", "get_schedule", "list_assignments", "list_courses"];
    const write = ["add_note", "create_task", "plan_work", "update_progress", "update_task", "update_work_block"];
    expect(tools.filter((t) => t.annotations?.readOnlyHint).map((t) => t.name).sort()).toEqual(read);
    expect(tools.filter((t) => !t.annotations?.readOnlyHint).map((t) => t.name).sort()).toEqual(write);
    for (const t of tools) {
      expect(t.annotations?.openWorldHint).toBe(false);
      expect(t.inputSchema.additionalProperties).toBe(false);
      if (write.includes(t.name)) expect(t.annotations?.destructiveHint).toBe(false);
    }
  });

  it("refuse unknown fields, hiding an item and clearing an estimate", async () => {
    const c = await connect();
    const ref = { kind: "assignment", id: ITEM };
    for (const args of [
      { ...ref, status: "ignored" },
      { ...ref, estimateHours: null },
      { ...ref, progress: 50, userId: "x" },
      { ...ref, progress: 101 },
      { ...ref },
      { kind: "assignment", id: "1; drop table", progress: 5 },
    ]) {
      expect((await call(c, "update_progress", args)).isError, JSON.stringify(args)).toBe(true);
    }
    expect((await call(c, "update_task", { id: ITEM, deletedAt: "2026-12-28" })).isError).toBe(true);
    expect(planning.patchState).not.toHaveBeenCalled();
    expect(planning.patchTask).not.toHaveBeenCalled();
  });

  it("list_assignments filters, pages by thirty and shows Israel time", async () => {
    planning.listItems.mockResolvedValue({
      items: [...Array.from({ length: 35 }, () => item()), item({ status: "submitted" }), item({ status: "ignored" }), item({ removed: true }), item({ dueAt: null })],
      focus: [ITEM],
    });
    const c = await connect();
    const first = (await call(c, "list_assignments", { course: "intro", dueTo: "2026-12-28" })).json();
    expect(first).toMatchObject({ total: 35, nextOffset: 30, suggestedToday: [ITEM] });
    expect(first.items).toHaveLength(30);
    expect(first.items[0].due).toBe("2026-12-28T23:59:00+02:00");
    const rest = (await call(c, "list_assignments", { dueTo: "2026-12-28", offset: 30 })).json();
    expect(rest.items).toHaveLength(5);
    expect(rest.nextOffset).toBeUndefined();
    expect((await call(c, "list_assignments", { dueTo: "2026-12-27" })).json().total).toBe(0);
    expect((await call(c, "list_assignments", { status: "submitted" })).json().total).toBe(1);
  });

  it("get_assignment returns text, never HTML", async () => {
    planning.getItem.mockResolvedValue({ ...item(), descriptionHtml: "<p>Do &lt;b&gt;</p><script>x()</script><ul><li>one</li></ul>", versions: [], blocks: [] });
    planning.getNotes.mockResolvedValue({ doc: null, version: 0 });
    const r = (await call(await connect(), "get_assignment", { kind: "assignment", id: ITEM })).json();
    expect(r.description).toBe("Do <b>\n- one");
  });

  it("get_schedule allows 31 days, also across a clock change, and strips id prefixes", async () => {
    calendar.getCalendar.mockResolvedValue({
      items: [{ id: `blk:${ITEM}`, layer: "block", title: "HW1", start: "2026-12-28T10:00:00Z", end: "2026-12-28T12:00:00Z", allDay: false, refKind: "assignment", refId: ITEM, location: null, status: "in_progress", done: false, afterDeadline: false, label: null }],
      partial: ["exam"],
    });
    const c = await connect();
    const r = (await call(c, "get_schedule", { from: "2026-12-01", to: "2026-12-31" })).json();
    expect(r.items[0]).toMatchObject({ blockId: ITEM, start: "2026-12-28T12:00:00+02:00", item: { kind: "assignment", id: ITEM } });
    expect(r.couldNotLoad).toEqual(["exam"]);
    expect((await call(c, "get_schedule", { from: "2026-10-01", to: "2026-10-31" })).isError).toBe(false);
    expect((await call(c, "get_schedule", { from: "2026-12-01", to: "2027-01-01" })).isError).toBe(true);
    expect((await call(c, "get_schedule", { from: "2026-12-05", to: "2026-12-01" })).isError).toBe(true);
    expect((await call(c, "get_schedule", { from: "2026-02-30", to: "2026-03-01" })).isError).toBe(true);
  });

  it("plan_work reads times without an offset as Israel time, in winter and summer", async () => {
    blocks.createBlock.mockImplementation(async (_: unknown, b: { startsAt: string; endsAt: string }) => ({ id: ITEM, ...b, note: null, done: false }));
    const c = await connect();
    const plan = (startsAt: string, endsAt: string) => call(c, "plan_work", { kind: "task", id: ITEM, startsAt, endsAt });
    await plan("2026-12-28T18:00", "2026-12-28T20:00");
    await plan("2026-07-01T18:00", "2026-07-01T18:00:00Z");
    expect(blocks.createBlock.mock.calls.map((x) => [x[1].startsAt, x[1].endsAt])).toEqual([
      ["2026-12-28T16:00:00.000Z", "2026-12-28T18:00:00.000Z"],
      ["2026-07-01T15:00:00.000Z", "2026-07-01T18:00:00.000Z"],
    ]);
    expect((await plan("2026-12-28", "2026-12-28T20:00")).isError).toBe(true);
    expect((await plan("2026-12-28T25:00", "2026-12-28T26:00")).isError).toBe(true);
  });

  it("a task's date alone means 23:59", async () => {
    planning.createTask.mockResolvedValue(item({ kind: "task" }));
    await call(await connect(), "create_task", { title: " Buy\u0000 book ", dueAt: "2026-12-28" });
    expect(planning.createTask.mock.calls[0]![1]).toMatchObject({ title: "Buy book", dueAt: "2026-12-28T21:59:00.000Z" });
  });

  it("add_note keeps what is there, and retries once when the student was typing", async () => {
    const old = { type: "paragraph", content: [{ type: "text", text: "mine" }] };
    planning.getNotes.mockResolvedValue({ doc: { type: "doc", content: [old] }, version: 3 });
    planning.putNotes.mockRejectedValueOnce(new AppError("version_conflict")).mockResolvedValueOnce({});
    const c = await connect();
    expect((await call(c, "add_note", { kind: "task", id: ITEM, text: "a\n\nb" })).isError).toBe(false);
    expect(planning.putNotes).toHaveBeenCalledTimes(2);
    expect(planning.putNotes.mock.calls[1]![2]).toEqual({ type: "doc", content: [old, { type: "paragraph", content: [{ type: "text", text: "a" }] }, { type: "paragraph" }, { type: "paragraph", content: [{ type: "text", text: "b" }] }] });
    expect((await call(c, "add_note", { kind: "task", id: ITEM, text: "x".repeat(2000) })).isError).toBe(false);
    expect((await call(c, "add_note", { kind: "task", id: ITEM, text: "x".repeat(2001) })).isError).toBe(true);
  });

  it("errors are readable and never leak what went wrong inside", async () => {
    const c = await connect();
    planning.listItems.mockRejectedValueOnce(new Error("password=hunter2 at db.internal"));
    const r = await call(c, "list_assignments");
    expect(r.isError).toBe(true);
    expect(r.text).not.toContain("hunter2");
    planning.patchState.mockRejectedValueOnce(new AppError("validation_failed", "Progress of a WebWork set comes from WebWork"));
    expect((await call(c, "update_progress", { kind: "assignment", id: ITEM, progress: 10 })).text).toContain("WebWork");
    planning.listItems.mockResolvedValueOnce({ items: Array.from({ length: 30 }, () => item({ title: "x".repeat(900) })), focus: [] });
    expect((await call(c, "list_assignments")).isError).toBe(true);
  });
});
