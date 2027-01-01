export const HOUSE_EDGE = 0.01;
export const RTP = 1 - HOUSE_EDGE;
export const STARTING_BALANCE = 10_000;
export const MIN_BET = 1;
export const MAX_BET = 100_000;
export const MINES_CELLS = 25;
export const CRASH_GROWTH = 0.12;
export const CRASH_CAP = 100;

export function floorMultiplier(value: number): number {
  return Math.floor(value * 100) / 100;
}

export function diceWinChance(target: number, direction: "above" | "below"): number {
  if (direction === "below") return target;
  return 100 - target;
}

export function diceMultiplier(target: number, direction: "above" | "below"): number {
  const chance = diceWinChance(target, direction);
  if (chance <= 0 || chance >= 100) {
    throw new Error("Win chance must be between 0 and 100");
  }
  return floorMultiplier((RTP * 100) / chance);
}

export function diceWins(
  roll: number,
  target: number,
  direction: "above" | "below",
): boolean {
  return direction === "below" ? roll < target : roll > target;
}

export function minesFairMultiplier(mines: number, revealedSafe: number): number {
  if (revealedSafe <= 0) return 1;
  let multiplier = 1;
  for (let i = 0; i < revealedSafe; i += 1) {
    multiplier *= (MINES_CELLS - i) / (MINES_CELLS - mines - i);
  }
  return multiplier;
}

export function minesMultiplier(mines: number, revealedSafe: number): number {
  if (revealedSafe <= 0) return 1;
  return floorMultiplier(minesFairMultiplier(mines, revealedSafe) * RTP);
}

export function payoutFor(bet: number, multiplier: number): number {
  return Math.floor(bet * multiplier);
}

export function crashMultiplierAt(elapsedMs: number): number {
  const seconds = Math.max(0, elapsedMs) / 1000;
  return Math.max(1, floorMultiplier(Math.exp(CRASH_GROWTH * seconds)));
}

export function crashElapsedFor(multiplier: number): number {
  if (multiplier <= 1) return 0;
  return (Math.log(multiplier) / CRASH_GROWTH) * 1000;
}

export function crashPointFromUnit(unit: number): number {
  const r = Math.min(0.999999, Math.max(0, unit));
  if (r < HOUSE_EDGE) return 1;
  const raw = RTP / (1 - r);
  return Math.min(CRASH_CAP, Math.max(1, floorMultiplier(raw)));
}

export function isValidBet(bet: unknown): bet is number {
  return (
    typeof bet === "number" &&
    Number.isInteger(bet) &&
    bet >= MIN_BET &&
    bet <= MAX_BET
  );
}

export function isValidMines(mines: unknown): mines is number {
  return typeof mines === "number" && Number.isInteger(mines) && mines >= 1 && mines <= 24;
}

export function isValidDiceTarget(target: unknown): target is number {
  return (
    typeof target === "number" &&
    Number.isFinite(target) &&
    target >= 2 &&
    target <= 98 &&
    Math.round(target * 100) === target * 100
  );
}
