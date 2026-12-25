import { beforeEach, describe, expect, it, vi } from "vitest";

// Fake values, built in code so secret scanners don't mistake them for real keys.
const A = "a".repeat(44);
const B = "b".repeat(44);
const state = vi.hoisted(() => ({ env: {} as Record<string, string | undefined> }));
vi.mock("@/server/env", () => ({ env: () => state.env }));

const { KeyLockError, canLock, lockKey, openKey } = await import("@/server/ingest/key-lock");

const NOA = "11111111-1111-4111-8111-111111111111";
const AMIT = "22222222-2222-4222-8222-222222222222";
const TOKEN = "cd".repeat(16);
const PLAIN = `https://moodle26.technion.ac.il/webservice/rest/server.php?wstoken=${TOKEN}`;

const reasonOf = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    expect(e).toBeInstanceOf(KeyLockError);
    expect(String(e)).not.toContain(TOKEN);
    return (e as InstanceType<typeof KeyLockError>).reason;
  }
  return "opened";
};

beforeEach(() => {
  state.env = { MOODLE_KEY_SECRET: A };
});

describe("the lock on Moodle keys", () => {
  it("opens what it locked, and never shows the key", () => {
    const locked = lockKey(NOA, PLAIN);
    expect(locked).toMatch(/^bk1\.[0-9a-f]{8}\.[\w-]+\.[\w-]+\.[\w-]+$/);
    expect(locked).not.toContain(TOKEN);
    expect(Buffer.from(locked.split(".")[3]!, "base64url").toString("latin1")).not.toContain(TOKEN);
    expect(openKey(NOA, locked)).toEqual({ plain: PLAIN, stale: false });
  });

  it("locks the same key differently every time", () => {
    const [x, y] = [lockKey(NOA, PLAIN), lockKey(NOA, PLAIN)];
    for (const part of [2, 3, 4]) expect(x.split(".")[part]).not.toBe(y.split(".")[part]);
  });

  it("doesn't open in another student's row", () => {
    expect(reasonOf(() => openKey(AMIT, lockKey(NOA, PLAIN)))).toBe("damaged");
  });

  it("doesn't open with another secret, or with none", () => {
    const locked = lockKey(NOA, PLAIN);
    state.env = { MOODLE_KEY_SECRET: B };
    expect(reasonOf(() => openKey(NOA, locked))).toBe("unknown_lock");
    state.env = {};
    expect(reasonOf(() => openKey(NOA, locked))).toBe("no_secret");
  });

  it("notices a change to any part", () => {
    const parts = lockKey(NOA, PLAIN).split(".");
    parts.forEach((part, i) => {
      // The first character always holds data bits, so changing it always changes the bytes.
      const changed = parts.with(i, (part[0] === "0" ? "1" : "0") + part.slice(1)).join(".");
      expect(reasonOf(() => openKey(NOA, changed)), `part ${i}`).toBe(i === 1 ? "unknown_lock" : "damaged");
    });
    expect(reasonOf(() => openKey(NOA, parts.slice(0, 4).join(".")))).toBe("damaged");
    expect(reasonOf(() => openKey(NOA, parts.with(4, parts[4]!.slice(0, 6)).join(".")))).toBe("damaged");
    expect(reasonOf(() => openKey(NOA, [...parts, "x"].join(".")))).toBe("damaged");
    expect(reasonOf(() => openKey(NOA, ""))).toBe("damaged");
  });

  it("still reads a key saved before the lock, and asks to save it again", () => {
    expect(openKey(NOA, PLAIN)).toEqual({ plain: PLAIN, stale: true });
    state.env = {};
    expect(openKey(NOA, PLAIN)).toEqual({ plain: PLAIN, stale: true });
  });

  it("opens with the previous secret while it is being replaced", () => {
    const locked = lockKey(NOA, PLAIN);
    state.env = { MOODLE_KEY_SECRET: B, MOODLE_KEY_SECRET_PREVIOUS: A };
    expect(openKey(NOA, locked)).toEqual({ plain: PLAIN, stale: true });
    expect(openKey(NOA, lockKey(NOA, PLAIN)).stale).toBe(false);
  });

  it("refuses to lock without a secret", () => {
    expect(canLock()).toBe(true);
    state.env = { MOODLE_KEY_SECRET_PREVIOUS: A };
    expect(canLock()).toBe(false);
    expect(reasonOf(() => lockKey(NOA, PLAIN))).toBe("no_secret");
  });
});
