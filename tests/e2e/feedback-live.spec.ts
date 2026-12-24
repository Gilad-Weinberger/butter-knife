import { expect, test, type APIRequestContext, type Browser } from "@playwright/test";

/**
 * The real API and database with the dev users john, noa and admin. Writes, so it only runs with
 * E2E_FEEDBACK_WRITES=1. Its request is public for a few seconds and is deleted at the end.
 * It never touches questions: opening one notifies every real student.
 */
test.skip(!process.env.E2E_FEEDBACK_WRITES, "writes to the shared database: set E2E_FEEDBACK_WRITES=1");
test.setTimeout(120_000);

const API = "/api/v1/feedback/requests";
const ADMIN = "/api/v1/admin/feedback/requests";
const TITLE = `[e2e] ${Date.now()}`;
interface Item {
  id: string;
  title: string;
  votes: number;
  voted: boolean;
}

async function signIn(browser: Browser, baseURL: string, name: string) {
  const context = await browser.newContext({ baseURL, extraHTTPHeaders: { "x-cfpp": "1", origin: baseURL } });
  const res = await context.request.get(`/api/auth/dev-login?as=${name}`);
  expect(res.ok(), `${name} signs in`).toBe(true);
  return context;
}
const get = async (r: APIRequestContext, url: string) => (await (await r.get(url)).json()).data;
const inFeed = async (r: APIRequestContext, id: string): Promise<Item | undefined> => (await get(r, `${API}?sort=new`)).items.find((x: Item) => x.id === id);

test("a request, from suggestion to done", async ({ browser, baseURL }) => {
  const [john, noa, admin] = await Promise.all([signIn(browser, baseURL!, "john"), signIn(browser, baseURL!, "noa"), signIn(browser, baseURL!, "admin")]);
  const [j, n, a] = [john.request, noa.request, admin.request];
  let id = "";
  try {
    const created = await j.post(API, { data: { title: TITLE } });
    expect(created.status()).toBe(201);
    id = (await created.json()).data.id;
    expect((await get(j, API)).unpublished.map((x: Item) => x.id)).toContain(id);
    expect(await (await n.get(`${API}?sort=new`)).text()).not.toContain(id);
    expect((await n.put(`${API}/${id}/vote`)).status()).toBe(404);
    expect((await n.get(`${API}/${id}`)).status()).toBe(404);
    expect((await n.post(`${API}/${id}/comments`, { data: { body: "too early" } })).status()).toBe(404);
    expect((await n.get(ADMIN)).status()).toBe(404);
    expect((await n.patch(`${ADMIN}/${id}`, { data: { status: "open" } })).status()).toBe(404);

    const waiting = (await get(a, ADMIN)).find((x: Item) => x.id === id);
    expect(waiting.authorName).toBeTruthy();
    expect((await a.patch(`${ADMIN}/${id}`, { data: { status: "open" } })).status()).toBe(204);
    const seen = await inFeed(n, id);
    expect(seen).toBeTruthy();
    expect(Object.keys(seen!).sort()).toEqual(["body", "comments", "id", "images", "mine", "publishedAt", "status", "title", "voted", "votes"]);

    for (let i = 0; i < 2; i++) expect((await n.put(`${API}/${id}/vote`)).status()).toBe(204);
    expect(await inFeed(n, id)).toMatchObject({ votes: 1, voted: true });
    expect(await inFeed(j, id)).toMatchObject({ votes: 1, voted: false });
    expect((await n.delete(`${API}/${id}/vote`)).status()).toBe(204);
    expect(await inFeed(n, id)).toMatchObject({ votes: 0, voted: false });

    const say = async (r: APIRequestContext, body: string): Promise<number> => {
      const res = await r.post(`${API}/${id}/comments`, { data: { body } });
      expect(res.status()).toBe(201);
      return (await res.json()).data.id;
    };
    const first = await say(n, "[e2e] one\ntwo");
    const second = await say(n, "[e2e] second");
    const raw = await (await j.get(`${API}/${id}/comments`)).text();
    const listed = JSON.parse(raw).data;
    expect(listed.nextAfter).toBeNull();
    expect(listed.items.map((c: { id: number; body: string; mine: boolean }) => [c.id, c.body, c.mine])).toEqual([[first, "[e2e] one\ntwo", false], [second, "[e2e] second", false]]);
    expect(Object.keys(listed.items[0]).sort()).toEqual(["authorName", "body", "createdAt", "id", "mine"]);
    const noaMe = await get(n, "/api/v1/me");
    expect(listed.items[0].authorName).toBe(noaMe.displayName);
    expect(raw).not.toContain(noaMe.id);
    expect((await get(j, `${API}/${id}/comments?after=${first}`)).items).toHaveLength(1);
    expect(await get(j, `${API}/${id}`)).toMatchObject({ comments: 2, mine: true });
    expect(await inFeed(n, id)).toMatchObject({ comments: 2 });
    expect((await j.delete(`/api/v1/feedback/comments/${first}`)).status()).toBe(404);
    expect((await j.delete(`/api/v1/admin/feedback/comments/${first}`)).status()).toBe(404);
    expect((await a.delete(`/api/v1/admin/feedback/comments/${first}`)).status()).toBe(204);
    expect((await n.delete(`/api/v1/feedback/comments/${second}`)).status()).toBe(204);
    expect(await get(j, `${API}/${id}`)).toMatchObject({ comments: 0 });
    await say(n, "[e2e] goes with the request");

    expect((await a.patch(`${ADMIN}/${id}`, { data: { status: "planned" } })).status()).toBe(204);
    const page = await john.newPage();
    await page.setExtraHTTPHeaders({});
    await page.goto("/app/feedback");
    const bell = page.locator("header details").last();
    await expect(bell.locator("summary [data-notify-dot]")).toBeVisible({ timeout: 30_000 });
    await bell.locator("summary").click();
    await expect(bell.getByRole("listitem").filter({ hasText: TITLE }).first()).toBeVisible();
    const mine = (await get(j, "/api/v1/notifications")).items.filter((x: { requestId?: string }) => x.requestId === id);
    expect(mine.map((x: { status: string }) => x.status)).toEqual(["planned", "open"]);
    expect((await j.post("/api/v1/notifications/read", { data: { ids: mine.map((x: { id: number }) => x.id) } })).status()).toBe(204);
    expect((await get(j, "/api/v1/notifications")).items.filter((x: { requestId?: string; read: boolean }) => x.requestId === id && !x.read)).toEqual([]);

    expect((await a.patch(`${ADMIN}/${id}`, { data: { status: "done" } })).status()).toBe(204);
    expect((await n.put(`${API}/${id}/vote`)).status()).toBe(404);
    expect((await n.delete(`${API}/${id}`)).status()).toBe(404);
  } finally {
    if (id) expect((await j.delete(`${API}/${id}`)).status()).toBe(204);
    if (id) expect((await n.get(`${API}/${id}`)).status()).toBe(404);
    if (id) expect((await get(n, `${API}/${id}/comments`)).items).toEqual([]);
    if (id) expect(await (await n.get(`${API}?view=done&sort=new`)).text()).not.toContain(id);
    await Promise.all([john, noa, admin].map((c) => c.close()));
  }
});

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

test("a bug report with a picture is seen by its writer and admins only", async ({ browser, baseURL }) => {
  const [john, noa, admin] = await Promise.all([signIn(browser, baseURL!, "john"), signIn(browser, baseURL!, "noa"), signIn(browser, baseURL!, "admin")]);
  const [j, n, a] = [john.request, noa.request, admin.request];
  const [IMAGES, BUGS, ADMIN_BUGS] = ["/api/v1/feedback/images", "/api/v1/feedback/bugs", "/api/v1/admin/feedback/bugs"];
  let id = "";
  try {
    const up = await j.post(IMAGES, { headers: { "content-type": "image/png" }, data: PNG });
    expect(up.status()).toBe(201);
    const picture = (await up.json()).data.id;
    expect((await j.post(IMAGES, { headers: { "content-type": "image/png" }, data: Buffer.from("<svg/>") })).status()).toBe(415);
    // Someone else's picture can't be attached, and nothing is saved.
    expect((await n.post(BUGS, { data: { body: "[e2e] not mine", images: [picture] } })).status()).toBe(422);
    expect((await get(n, BUGS)).filter((b: { body: string }) => b.body.startsWith("[e2e]"))).toHaveLength(0);

    const sent = await j.post(BUGS, { data: { body: `${TITLE} broke`, page: "/app", images: [picture] } });
    expect(sent.status()).toBe(201);
    id = (await sent.json()).data.id;
    expect((await get(j, BUGS)).find((b: Item) => b.id === id)).toMatchObject({ images: [picture], status: "new", page: "/app" });
    const file = await j.get(`${IMAGES}/${picture}`);
    expect(file.headers()["content-security-policy"]).toContain("sandbox");
    expect((await file.body()).equals(PNG)).toBe(true);
    expect((await a.get(`${IMAGES}/${picture}`)).status()).toBe(200);
    expect((await n.get(`${IMAGES}/${picture}`)).status()).toBe(404);
    expect((await n.get(ADMIN_BUGS)).status()).toBe(404);
    expect((await n.delete(`${BUGS}/${id}`)).status()).toBe(404);

    expect((await a.patch(`${ADMIN_BUGS}/${id}`, { data: { status: "fixed" } })).status()).toBe(204);
    expect((await get(j, "/api/v1/notifications")).items.find((x: { bugId?: string }) => x.bugId === id)).toMatchObject({ kind: "bug_status", status: "fixed" });
    expect((await j.delete(`${BUGS}/${id}`)).status()).toBe(204);
    id = "";
    expect((await j.get(`${IMAGES}/${picture}`)).status()).toBe(404);
  } finally {
    if (id) await j.delete(`${BUGS}/${id}`);
    await Promise.all([john.close(), noa.close(), admin.close()]);
  }
});
