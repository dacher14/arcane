import { describe, expect, it } from "vitest";
import {
  boxesMultiplier,
  coinExpected,
  coinTable,
  lumenMultiplier,
  LUMEN_LEVELS,
  plinkoExpected,
  plinkoTable,
} from "../src/lib/casino/originals";

describe("originals math", () => {
  it("keeps plinko tables near a 3% house edge", () => {
    for (const rows of [8, 12, 16]) {
      for (const risk of ["low", "medium", "high"] as const) {
        const table = plinkoTable(rows, risk);
        expect(table).toHaveLength(rows + 1);
        expect(table[0]).toBe(table[rows]);
        const ev = plinkoExpected(rows, risk);
        expect(ev).toBeGreaterThan(0.94);
        expect(ev).toBeLessThan(0.99);
      }
    }
  });

  it("raises the lumen multiplier after each safe lane and prices the first step near 97%", () => {
    for (const level of Object.values(LUMEN_LEVELS)) {
      const first = lumenMultiplier(1, level.survive);
      expect(first).toBeGreaterThan(1);
      expect(lumenMultiplier(2, level.survive)).toBeGreaterThan(first);
      expect(level.survive * first).toBeGreaterThan(0.95);
      expect(level.survive * first).toBeLessThan(0.99);
    }
  });

  it("pays boxes and coins with the same target return", () => {
    expect(boxesMultiplier(3) * (1 / 3)).toBeCloseTo(0.97, 2);
    expect(boxesMultiplier(5) * (1 / 5)).toBeCloseTo(0.97, 2);
    expect(coinTable()).toHaveLength(6);
    expect(coinExpected()).toBeGreaterThan(0.94);
    expect(coinExpected()).toBeLessThan(0.99);
  });
});
