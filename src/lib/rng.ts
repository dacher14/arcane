import { randomBytes, randomInt } from "node:crypto";

export function randomUnit(): number {
  const buf = randomBytes(6);
  const n = buf.readUIntBE(0, 6);
  return (n + 1) / (2 ** 48 + 1);
}

export function randomDiceRoll(): number {
  return randomInt(0, 10_000) / 100;
}

export function shuffleIndexes(count: number): number[] {
  const items = Array.from({ length: count }, (_, i) => i);
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = randomInt(0, i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

export function pickMinePositions(mines: number, cells = 25): number[] {
  return shuffleIndexes(cells).slice(0, mines).sort((a, b) => a - b);
}
