import { describe, expect, it } from "vitest";
import {
  crashMultiplierAt,
  crashPointFromUnit,
  diceMultiplier,
  diceWinChance,
  diceWins,
  minesMultiplier,
  payoutFor,
} from "../src/lib/games/math";

describe("dice math", () => {
  it("computes win chance from target and direction", () => {
    expect(diceWinChance(25, "below")).toBe(25);
    expect(diceWinChance(25, "above")).toBe(75);
  });

  it("applies a 1% house edge to the payout multiplier", () => {
    expect(diceMultiplier(50, "below")).toBe(1.98);
    expect(diceMultiplier(25, "below")).toBe(3.96);
  });

  it("settles above and below against the server roll", () => {
    expect(diceWins(12.34, 50, "below")).toBe(true);
    expect(diceWins(50, 50, "below")).toBe(false);
    expect(diceWins(50.01, 50, "above")).toBe(true);
    expect(diceWins(49.99, 50, "above")).toBe(false);
  });
});

describe("mines math", () => {
  it("starts at 1.00x and rises after safe reveals", () => {
    expect(minesMultiplier(3, 0)).toBe(1);
    expect(minesMultiplier(3, 1)).toBeGreaterThan(1);
    expect(minesMultiplier(3, 2)).toBeGreaterThan(minesMultiplier(3, 1));
  });

  it("pays more when the board is denser", () => {
    expect(minesMultiplier(10, 1)).toBeGreaterThan(minesMultiplier(3, 1));
  });
});

describe("crash math", () => {
  it("maps a low unit roll to an instant 1.00x crash", () => {
    expect(crashPointFromUnit(0.005)).toBe(1);
  });

  it("grows from 1.00x and never exceeds the crash cap for ordinary rolls", () => {
    expect(crashMultiplierAt(0)).toBe(1);
    expect(crashMultiplierAt(2000)).toBeGreaterThan(1);
    expect(crashPointFromUnit(0.5)).toBeGreaterThan(1);
    expect(crashPointFromUnit(0.999999)).toBeLessThanOrEqual(100);
  });

  it("floors payouts to whole DEMO CREDITS", () => {
    expect(payoutFor(100, 1.98)).toBe(198);
    expect(payoutFor(33, 1.98)).toBe(65);
  });
});
