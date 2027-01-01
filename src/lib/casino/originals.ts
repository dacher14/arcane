export const ORIGINALS_RTP = 0.97;

export type PlinkoRisk = "low" | "medium" | "high";

export const LUMEN_LEVELS = {
  easy: { survive: 0.78, lanes: 10, label: "Easy" },
  medium: { survive: 0.62, lanes: 12, label: "Medium" },
  hard: { survive: 0.48, lanes: 14, label: "Hard" },
  extreme: { survive: 0.34, lanes: 16, label: "Extreme" },
} as const;

export type LumenLevel = keyof typeof LUMEN_LEVELS;

const COIN_RAW = [0, 0.2, 0.5, 1.6, 4.5, 18];

function binom(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let out = 1;
  for (let i = 1; i <= k; i += 1) out = (out * (n - k + i)) / i;
  return out;
}

export function plinkoChance(rows: number, slot: number): number {
  return binom(rows, slot) / 2 ** rows;
}

function plinkoRaw(rows: number, risk: PlinkoRisk): number[] {
  const mid = rows / 2;
  return Array.from({ length: rows + 1 }, (_, slot) => {
    const dist = mid === 0 ? 0 : Math.abs(slot - mid) / mid;
    if (risk === "low") return 0.55 + dist * 1.15;
    if (risk === "medium") return 0.35 + dist ** 1.7 * 3.4;
    return 0.2 + dist ** 2.4 * 14;
  });
}

export function plinkoTable(rows: number, risk: PlinkoRisk): number[] {
  const raw = plinkoRaw(rows, risk);
  let ev = 0;
  for (let slot = 0; slot <= rows; slot += 1) ev += plinkoChance(rows, slot) * raw[slot];
  const scale = ORIGINALS_RTP / ev;
  return raw.map((value) => Math.round(value * scale * 100) / 100);
}

export function plinkoExpected(rows: number, risk: PlinkoRisk): number {
  const table = plinkoTable(rows, risk);
  let ev = 0;
  for (let slot = 0; slot <= rows; slot += 1) ev += plinkoChance(rows, slot) * table[slot];
  return ev;
}

export function lumenMultiplier(steps: number, survive: number): number {
  if (steps <= 0) return 1;
  return Math.round((ORIGINALS_RTP / survive ** steps) * 100) / 100;
}

export function boxesMultiplier(count: number): number {
  return Math.round(count * ORIGINALS_RTP * 100) / 100;
}

export function coinChance(faces: number): number {
  return binom(5, faces) / 32;
}

export function coinTable(): number[] {
  let ev = 0;
  for (let faces = 0; faces <= 5; faces += 1) ev += coinChance(faces) * COIN_RAW[faces];
  const scale = ORIGINALS_RTP / ev;
  return COIN_RAW.map((value) => Math.round(value * scale * 100) / 100);
}

export function coinExpected(): number {
  const table = coinTable();
  let ev = 0;
  for (let faces = 0; faces <= 5; faces += 1) ev += coinChance(faces) * table[faces];
  return ev;
}
