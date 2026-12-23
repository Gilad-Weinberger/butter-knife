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
    expect((await n.get(ADMIN)).status()).toBe(404);
    expect((await n.patch(`${ADMIN}/${id}`, { data: { status: "open" } })).status()).toBe(404);

    const waiting = (await get(a, ADMIN)).find((x: Item) => x.id === id);
    expect(waiting.authorName).toBeTruthy();
    expect((await a.patch(`${ADMIN}/${id}`, { data: { status: "open" } })).status()).toBe(204);
    const seen = await inFeed(n, id);
    expect(seen).toBeTruthy();
    expect(Object.keys(seen!).sort()).toEqual(["body", "id", "mine", "publishedAt", "status", "title", "voted", "votes"]);

    for (let i = 0; i < 2; i++) expect((await n.put(`${API}/${id}/vote`)).status()).toBe(204);
    expect(await inFeed(n, id)).toMatchObject({ votes: 1, voted: true });
    expect(await inFeed(j, id)).toMatchObject({ votes: 1, voted: false });
    expect((await n.delete(`${API}/${id}/vote`)).status()).toBe(204);
    expect(await inFeed(n, id)).toMatchObject({ votes: 0, voted: false });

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
    if (id) expect(await (await n.get(`${API}?view=done&sort=new`)).text()).not.toContain(id);
    await Promise.all([john, noa, admin].map((c) => c.close()));
  }
});
