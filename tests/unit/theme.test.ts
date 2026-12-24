import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyTheme, storedTheme, watchTheme } from "@/lib/theme";

const KEY = "cfpp-theme";
let store: Map<string, string>;
let html: { dataset: { theme?: string } };
let computerDark: boolean;
let computer: EventTarget;
let win: EventTarget;

const setComputer = (dark: boolean) => {
  computerDark = dark;
  computer.dispatchEvent(new Event("change"));
};

beforeEach(() => {
  store = new Map();
  html = { dataset: {} };
  computerDark = false;
  computer = new EventTarget();
  Object.defineProperty(computer, "matches", { get: () => computerDark });
  win = new EventTarget();
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  vi.stubGlobal("document", { documentElement: html });
  vi.stubGlobal("matchMedia", () => computer);
  vi.stubGlobal("window", win);
});
afterEach(() => vi.unstubAllGlobals());

describe("theme", () => {
  it("paints and remembers the choice", () => {
    applyTheme("dark");
    expect([html.dataset.theme, storedTheme()]).toEqual(["dark", "dark"]);
    applyTheme("light");
    expect([html.dataset.theme, storedTheme()]).toEqual(["light", "light"]);
    computerDark = true;
    applyTheme("system");
    expect([html.dataset.theme, storedTheme()]).toEqual(["dark", "system"]);
  });

  it("still paints when storage is blocked", () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });
    applyTheme("dark");
    expect(html.dataset.theme).toBe("dark");
    // The choice holds until the page closes, also when the computer switches.
    expect(storedTheme()).toBe("dark");
    const stop = watchTheme();
    applyTheme("light");
    setComputer(true);
    expect(html.dataset.theme).toBe("light");
    stop();
  });

  it("follows the computer only on system, until stopped", () => {
    const stop = watchTheme();
    applyTheme("light");
    setComputer(true);
    expect(html.dataset.theme).toBe("light");
    applyTheme("system");
    setComputer(false);
    expect(html.dataset.theme).toBe("light");
    setComputer(true);
    expect(html.dataset.theme).toBe("dark");
    stop();
    setComputer(false);
    expect(html.dataset.theme).toBe("dark");
  });

  it("follows a choice made in another tab", () => {
    const stop = watchTheme();
    applyTheme("light");
    store.set(KEY, "dark");
    win.dispatchEvent(Object.assign(new Event("storage"), { key: "other" }));
    expect(html.dataset.theme).toBe("light");
    win.dispatchEvent(Object.assign(new Event("storage"), { key: KEY }));
    expect(html.dataset.theme).toBe("dark");
    stop();
  });
});
