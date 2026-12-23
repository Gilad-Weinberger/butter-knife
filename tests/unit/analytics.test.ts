import { beforeEach, describe, expect, it, vi } from "vitest";
import { AnalyticsEventBody } from "@/shared/contracts/analytics";
import { analyticsPage } from "@/shared/domain/analytics-page";

const state = vi.hoisted(() => ({
  env: {} as Record<string, string | undefined>,
  profile: { data: { prefs: {} as unknown } as { prefs: unknown } | null, error: null as unknown },
  sent: vi.fn<(message: Record<string, unknown>) => Promise<undefined>>(async () => undefined),
  jobs: [] as Array<Promise<void>>,
}));
vi.mock("@/server/env", () => ({ env: () => state.env }));
vi.mock("next/server", () => ({ after: (job: () => Promise<void>) => void state.jobs.push(job()) }));
vi.mock("posthog-node", () => ({
  PostHog: class {
    captureImmediate = state.sent;
  },
}));

const { analyticsId, routePattern, safeProps, track, trackSystem } = await import("@/server/observability/analytics");

const USER = "11111111-1111-4111-8111-111111111111";
const SECRET = "s".repeat(32);
const db = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => state.profile }) }) }) } as never;
const student = { userId: USER, db };
const settle = () => Promise.all(state.jobs);

beforeEach(() => {
  state.env = { NODE_ENV: "test", APP_ENV: "test", POSTHOG_KEY: "phc_test", ANALYTICS_ID_SECRET: SECRET };
  state.profile = { data: { prefs: {} }, error: null };
  state.sent.mockReset();
  state.sent.mockResolvedValue(undefined);
  state.jobs = [];
});

describe("what is sent", () => {
  it("uses a stable code that changes with the secret and hides the user id", () => {
    const id = analyticsId(USER, SECRET);
    expect(id).toMatch(/^[0-9a-f]{32}$/);
    expect(id).toBe(analyticsId(USER, SECRET));
    expect(id).not.toBe(analyticsId(USER, "t".repeat(32)));
    expect(id).not.toContain(USER.slice(0, 8));
  });

  it("drops anything that could be free text", () => {
    expect(safeProps({ a: 1, b: false, c: "moodle_ws", d: "Homework 3", e: "תרגיל", f: "john@example.com", g: "https://x.y/?t=1", h: "a".repeat(81), i: NaN, j: undefined })).toEqual({ a: 1, b: false, c: "moodle_ws" });
  });

  it("removes ids from addresses", () => {
    expect(routePattern(`/api/v1/tasks/${USER}/state`)).toBe("/api/v1/tasks/:id/state");
    expect(routePattern("/api/v1/feedback/comments/42")).toBe("/api/v1/feedback/comments/:id");
    expect(routePattern("/api/v1/me")).toBe("/api/v1/me");
  });

  it("sends the code, no person profile, and where it came from", async () => {
    track(student, "page_viewed", { page: "calendar" });
    track({ ...student, clientId: "c" }, "work_block_deleted", {});
    await settle();
    expect(state.sent).toHaveBeenCalledTimes(2);
    expect(state.sent.mock.calls[0]?.[0]).toEqual({
      distinctId: analyticsId(USER, SECRET),
      event: "page_viewed",
      properties: { page: "calendar", via: "app", env: "development" },
      options: { process_person_profile: false },
    });
    expect(state.sent.mock.calls[1]?.[0]).toMatchObject({ properties: { via: "claude" } });
    expect(JSON.stringify(state.sent.mock.calls)).not.toContain(USER);
  });

  it("marks live events, so the charts can leave the rest out", async () => {
    state.env.NODE_ENV = "production";
    for (const env of ["production", "preview"]) {
      state.env.APP_ENV = env;
      trackSystem("account_deleted", {});
    }
    await settle();
    expect(state.sent.mock.calls.map((c) => (c[0].properties as { env: string }).env)).toEqual(["production", "preview"]);
  });

  it("ties service events to nobody", async () => {
    trackSystem("feed_recovered", { kind: "moodle" });
    await settle();
    expect(state.sent.mock.calls[0]?.[0]).toMatchObject({ distinctId: "server", properties: { kind: "moodle" } });
  });
});

describe("when nothing is sent", () => {
  const count = async () => {
    track(student, "page_viewed", { page: "calendar" });
    await settle();
    return state.sent.mock.calls.length;
  };

  it("turned off by the student", async () => {
    state.profile = { data: { prefs: { analytics: false } }, error: null };
    expect(await count()).toBe(0);
  });

  it("the choice can't be read", async () => {
    state.profile = { data: null, error: { message: "down" } };
    expect(await count()).toBe(0);
    state.profile = { data: null, error: null };
    expect(await count()).toBe(0);
    state.profile = { data: { prefs: { analytics: "no" } }, error: null };
    expect(await count()).toBe(0);
  });

  it("the key or the secret is missing", async () => {
    state.env.POSTHOG_KEY = undefined;
    expect(await count()).toBe(0);
    state.env.POSTHOG_KEY = "phc_test";
    state.env.ANALYTICS_ID_SECRET = undefined;
    expect(await count()).toBe(0);
  });

  it("PostHog failing never reaches the caller", async () => {
    state.sent.mockRejectedValue(new Error("offline"));
    expect(() => track(student, "page_viewed", { page: "calendar" })).not.toThrow();
    await expect(settle()).resolves.toBeDefined();
  });
});

describe("page names", () => {
  it.each([
    ["/app", { page: "calendar" }],
    [`/app/a/${USER}`, { page: "assignment" }],
    [`/app/t/${USER}`, { page: "task" }],
    ["/app/settings", { page: "settings" }],
    ["/app/feedback", { page: "feedback" }],
    [`/app/feedback/${USER}`, { page: "feature_request" }],
    ["/app/onboarding/courses", { page: "onboarding", step: "courses" }],
    ["/privacy", null],
    ["/app/something-new", null],
  ])("%s", (path, expected) => expect(analyticsPage(path)).toEqual(expected));

  it("the browser can report only the listed events and names", () => {
    expect(AnalyticsEventBody.safeParse({ event: "page_viewed", page: "calendar" }).success).toBe(true);
    expect(AnalyticsEventBody.safeParse({ event: "page_viewed", page: "/app/a/1" }).success).toBe(false);
    expect(AnalyticsEventBody.safeParse({ event: "page_viewed", page: "calendar", title: "x" }).success).toBe(false);
    expect(AnalyticsEventBody.safeParse({ event: "signed_up", method: "google" }).success).toBe(false);
  });
});
