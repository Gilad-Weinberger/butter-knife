import { describe, expect, it } from "vitest";
import { DENY, FIELD_POOLS, GENERAL_POOL, fieldPool, itemIcon, sourceIcon, SOURCE_ICONS } from "@/shared/domain/item-icon";

const pools: Array<[string, readonly string[]]> = [["general", GENERAL_POOL], ...Object.entries(FIELD_POOLS)];
const ids = Array.from({ length: 400 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);

describe("item icons", () => {
  it("is stable for an id", () => {
    for (const id of ids.slice(0, 20)) expect(itemIcon(id, "234114")).toBe(itemIcon(id, "234114"));
  });

  it("never offers a denied, multi-person or flag emoji", () => {
    for (const [name, pool] of pools) {
      for (const e of pool) {
        expect(DENY.has(e), `${name}: ${e}`).toBe(false);
        expect(e, `${name}: ZWJ in ${e}`).not.toMatch(/\u200D/);
        expect(e, `${name}: skin tone in ${e}`).not.toMatch(/[\u{1F3FB}-\u{1F3FF}]/u);
        expect(e, `${name}: flag in ${e}`).not.toMatch(/[\u{1F1E6}-\u{1F1FF}]/u);
      }
    }
  });

  it("has no duplicates inside a pool", () => {
    for (const [name, pool] of pools) expect(new Set(pool).size, name).toBe(pool.length);
  });

  it("leans toward the course's field", () => {
    const cs = FIELD_POOLS["23"]!;
    const hits = ids.filter((id) => cs.includes(itemIcon(id, "234114"))).length;
    expect(hits / ids.length).toBeGreaterThan(0.45);
    expect(hits / ids.length).toBeLessThan(0.8);
  });

  it("uses the general pool without a known faculty", () => {
    expect(fieldPool(null)).toBeNull();
    expect(fieldPool("999001")).toBeNull();
    for (const id of ids.slice(0, 50)) expect(GENERAL_POOL).toContain(itemIcon(id, null));
  });

  it("spreads picks across the pool", () => {
    expect(new Set(ids.map((id) => itemIcon(id, null))).size).toBeGreaterThan(GENERAL_POOL.length * 0.8);
  });
});

describe("sourceIcon", () => {
  it("gives each synced source its reserved glyph", () => {
    expect(sourceIcon("moodle")).toBe("🎓");
    expect(sourceIcon("grpp")).toBe("⌨️");
    expect(sourceIcon("webwork")).toBe("Σ");
  });

  it("has none for manual items and tasks", () => {
    expect(sourceIcon("manual")).toBeNull();
    expect(sourceIcon("task")).toBeNull();
  });

  it("never collides with a random pick", () => {
    for (const g of Object.values(SOURCE_ICONS)) {
      expect(DENY.has(g)).toBe(true);
      for (const [, pool] of pools) expect(pool).not.toContain(g);
    }
  });
});
