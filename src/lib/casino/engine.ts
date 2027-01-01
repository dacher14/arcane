import { randomInt } from "node:crypto";
import { sql, withTransaction, type Queryable } from "../db";
import { ApiError } from "../http";
import { randomUnit } from "../rng";
import { creditPayout, debitBet, withIdempotency } from "../wallet";
import {
  boxesMultiplier,
  coinTable,
  LUMEN_LEVELS,
  lumenMultiplier,
  plinkoTable,
  type LumenLevel,
  type PlinkoRisk,
} from "./originals";

const MAX_BET = 100_000;
const SUITS = ["♠", "♥", "♦", "♣"];
const BJ_VALUES = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const WAR_RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
const WAR_VALUES: Record<string, number> = {
  "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7, "8": 8, "9": 9, "10": 10, J: 11, Q: 12, K: 13, A: 14,
};
const VP_VALUES = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
const TCP_VALUES = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];

type Card = { suit: string; value: string; idx?: number; numValue?: number; rank?: number | string; id?: string };

function intBet(value: unknown): number {
  const bet = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(bet) || bet < 1 || bet > MAX_BET) {
    throw new ApiError(400, "Bet must be a whole number of DEMO CREDITS.");
  }
  return bet;
}

function payoutOf(bet: number, multiplier: number): number {
  return Math.max(0, Math.floor(bet * multiplier));
}

function pick<T>(items: T[]): T {
  return items[randomInt(0, items.length)];
}

function bjCard(): Card {
  const idx = randomInt(0, 13);
  return { suit: pick(SUITS), value: BJ_VALUES[idx], idx };
}

function bjValue(cards: Card[]): number {
  let val = 0;
  let aces = 0;
  for (const card of cards) {
    if (card.value === "A") {
      val += 11;
      aces += 1;
    } else if (["K", "Q", "J"].includes(card.value)) val += 10;
    else val += Number(card.value);
  }
  while (val > 21 && aces > 0) {
    val -= 10;
    aces -= 1;
  }
  return val;
}

function warCard(exclude: Card[] = []): Card {
  for (let i = 0; i < 40; i += 1) {
    const rank = pick(WAR_RANKS);
    const suit = pick(SUITS);
    if (!exclude.some((card) => card.suit === suit && (card.rank === rank || card.value === rank))) {
      return { suit, rank, value: rank, numValue: WAR_VALUES[rank] };
    }
  }
  const rank = pick(WAR_RANKS);
  return { suit: pick(SUITS), rank, value: rank, numValue: WAR_VALUES[rank] };
}

function vpCard(): Card {
  const idx = randomInt(0, 13);
  return { suit: pick(SUITS), value: VP_VALUES[idx], rank: idx + 2 };
}

function tcpCard(): Card {
  const idx = randomInt(0, 13);
  return { suit: pick(SUITS), value: TCP_VALUES[idx], rank: idx + 2 };
}

function dtCard(): Card {
  const idx = randomInt(0, 13);
  return { suit: pick(SUITS), value: BJ_VALUES[idx], numValue: idx + 1 };
}

async function balanceOf(tx: Queryable, userId: string): Promise<number> {
  const rows = await tx.query<{ balance: number }>("select balance from users where id = $1", [userId]);
  return Number(rows[0]?.balance ?? 0);
}

async function insertRound(
  tx: Queryable,
  id: string,
  userId: string,
  game: string,
  bet: number,
  status: string,
  payout: number,
  multiplier: number,
  details: unknown,
): Promise<string> {
  await tx.query(
    `insert into game_rounds (id, user_id, game, status, bet, payout, multiplier, details, settled_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, case when $4 = 'active' then null else now() end)`,
    [id, userId, game, status, bet, payout, multiplier, JSON.stringify(details)],
  );
  return id;
}

async function settleInstant(
  userId: string,
  game: string,
  bet: number,
  key: string,
  build: () => { payout: number; multiplier: number; details: Record<string, unknown> },
) {
  return withIdempotency(userId, key, `casino.${game}`, async (tx) => {
    const roundId = crypto.randomUUID();
    await debitBet(tx, userId, bet, game, roundId, key);
    const built = build();
    const balance = await creditPayout(tx, userId, built.payout, game, roundId);
    await tx.query(
      `insert into game_rounds (id, user_id, game, status, bet, payout, multiplier, details, settled_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, now())`,
      [
        roundId,
        userId,
        game,
        built.payout > 0 ? "won" : "lost",
        bet,
        built.payout,
        built.multiplier,
        JSON.stringify(built.details),
      ],
    );
    return { roundId, balance, payout: built.payout, multiplier: built.multiplier, ...built.details };
  });
}

function diceResult(bet: number, params: Record<string, unknown>) {
  const mode = String(params.mode ?? "under");
  const target = Number(params.target ?? 50);
  const rangeMin = Number(params.rangeMin ?? 25);
  const rangeMax = Number(params.rangeMax ?? 75);
  let chance = 50;
  if (mode === "under") chance = target;
  else if (mode === "over") chance = 100 - target;
  else if (mode === "exact") chance = 1;
  else if (mode === "range") chance = Math.max(0, rangeMax - rangeMin + 1);
  if (chance <= 0) throw new ApiError(400, "That dice bet cannot win.");
  const multiplier = 98 / chance;
  const roll = randomInt(1, 101);
  const won =
    mode === "under" ? roll < target :
    mode === "over" ? roll > target :
    mode === "exact" ? roll === target :
    mode === "range" ? roll >= rangeMin && roll <= rangeMax : false;
  return {
    payout: won ? payoutOf(bet, multiplier) : 0,
    multiplier: won ? multiplier : 0,
    details: { roll, won, mode, target, rangeMin, rangeMax, multiplier: won ? multiplier : 0 },
  };
}

function limboResult(bet: number, params: Record<string, unknown>) {
  const target = Number(params.target ?? 2);
  if (!Number.isFinite(target) || target < 1.01 || target > 1000) throw new ApiError(400, "Invalid Limbo target.");
  const outcome = Math.max(1, 0.99 / randomUnit());
  const won = outcome >= target;
  return {
    payout: won ? payoutOf(bet, target) : 0,
    multiplier: won ? target : 0,
    details: { outcome, won, target },
  };
}

function coinResult(bet: number, params: Record<string, unknown>) {
  const choice = params.choice === "tails" ? "tails" : "heads";
  const heads = randomUnit() > 0.5;
  const won = (heads && choice === "heads") || (!heads && choice === "tails");
  return {
    payout: won ? payoutOf(bet, 1.96) : 0,
    multiplier: won ? 1.96 : 0,
    details: { heads, choice, won },
  };
}

const KENO_PAYOUT: Record<number, number[]> = {
  1: [0, 3.8],
  2: [0, 1.5, 9],
  3: [0, 1, 2.5, 26],
  4: [0, 0.5, 1.5, 6, 50],
  5: [0, 0.3, 1, 3, 15, 100],
  6: [0, 0, 0.5, 2, 6, 40, 250],
  7: [0, 0, 0.3, 1.5, 4, 15, 80, 500],
  8: [0, 0, 0, 1, 2, 8, 30, 150, 1000],
  9: [0, 0, 0, 0.5, 1.5, 5, 15, 60, 300, 2000],
  10: [0, 0, 0, 0, 1, 3, 10, 30, 100, 500, 5000],
};
const KENO_RISK: Record<string, number[]> = {
  classic: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  low: [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4],
  medium: [0.3, 0.4, 0.5, 0.7, 1, 1.5, 2, 2.5, 3, 4],
  high: [0.1, 0.2, 0.3, 0.5, 0.8, 1.5, 3, 5, 8, 12],
};

function kenoResult(bet: number, params: Record<string, unknown>) {
  const selected = Array.isArray(params.selected) ? params.selected.map(Number) : [];
  const unique = [...new Set(selected)].filter((n) => Number.isInteger(n) && n >= 1 && n <= 40);
  if (unique.length < 1 || unique.length > 10) throw new ApiError(400, "Pick between 1 and 10 Keno numbers.");
  const risk = typeof params.risk === "string" && KENO_RISK[params.risk] ? params.risk : "classic";
  const drawn = new Set<number>();
  while (drawn.size < 10) drawn.add(randomInt(1, 41));
  const hits = unique.filter((n) => drawn.has(n)).length;
  const base = KENO_PAYOUT[unique.length]?.[hits] ?? 0;
  const mult = base * (KENO_RISK[risk][hits] ?? 0);
  return {
    payout: mult > 0 ? payoutOf(bet, mult) : 0,
    multiplier: mult,
    details: { drawn: [...drawn], selected: unique, hits, risk, multiplier: mult },
  };
}

const SLOT_SYMBOLS = ["🍒", "🍋", "🍊", "🍇", "⭐", "7️⃣", "💎", "🔔", "🍀"];
const SLOT_PAY: Record<string, Record<number, number>> = {
  "7️⃣": { 3: 50, 4: 200, 5: 1000 },
  "💎": { 3: 25, 4: 100, 5: 500 },
  "⭐": { 3: 15, 4: 60, 5: 300 },
  "🔔": { 3: 10, 4: 40, 5: 200 },
  "🍀": { 3: 10, 4: 40, 5: 200 },
  "🍇": { 3: 6, 4: 24, 5: 120 },
  "🍊": { 3: 4, 4: 16, 5: 80 },
  "🍋": { 3: 3, 4: 12, 5: 60 },
  "🍒": { 3: 2, 4: 8, 5: 40 },
};
const SLOT_VOL: Record<string, { weights: number[]; payMultiplier: number; winChance: number }> = {
  low: { weights: [30, 25, 22, 18, 3, 0.5, 0.8, 0.5, 0.2], payMultiplier: 0.3, winChance: 0.25 },
  medium: { weights: [18, 17, 16, 15, 12, 6, 7, 6, 3], payMultiplier: 0.6, winChance: 0.15 },
  high: { weights: [12, 12, 11, 10, 15, 12, 13, 10, 5], payMultiplier: 1.2, winChance: 0.08 },
  extreme: { weights: [6, 6, 6, 6, 18, 18, 18, 16, 6], payMultiplier: 2.5, winChance: 0.04 },
  jackpot: { weights: [3, 3, 3, 4, 20, 25, 22, 15, 5], payMultiplier: 5, winChance: 0.02 },
};

function weightedSymbol(weights: number[]): string {
  const total = weights.reduce((a, b) => a + b, 0);
  let rand = randomUnit() * total;
  for (let i = 0; i < weights.length; i += 1) {
    rand -= weights[i];
    if (rand <= 0) return SLOT_SYMBOLS[i];
  }
  return SLOT_SYMBOLS[0];
}

function slotsResult(bet: number, params: Record<string, unknown>) {
  const reelCount = [3, 4, 5].includes(Number(params.reelCount)) ? Number(params.reelCount) : 5;
  const rowCount = [3, 4, 5].includes(Number(params.rowCount)) ? Number(params.rowCount) : 3;
  const volatility = typeof params.volatility === "string" && SLOT_VOL[params.volatility] ? params.volatility : "medium";
  const vol = SLOT_VOL[volatility];
  const reels: string[][] = [];
  const force = randomUnit() < vol.winChance;
  const target = weightedSymbol(vol.weights);
  const matchLength = randomUnit() < 0.15 ? Math.min(4, reelCount) : Math.min(3, reelCount);
  for (let r = 0; r < reelCount; r += 1) {
    const col: string[] = [];
    for (let row = 0; row < rowCount; row += 1) {
      if (force && row === Math.floor(rowCount / 2) && r < matchLength) col.push(target);
      else col.push(weightedSymbol(vol.weights));
    }
    reels.push(col);
  }
  let totalMult = 0;
  const winLines: Array<Record<string, unknown>> = [];
  for (let rowIdx = 0; rowIdx < rowCount; rowIdx += 1) {
    const line = reels.map((col) => col[rowIdx]);
    let matchCount = 1;
    for (let i = 1; i < line.length; i += 1) {
      if (line[i] === line[0]) matchCount += 1;
      else break;
    }
    const payMultiplier = rowIdx === Math.floor(rowCount / 2) ? 1 : 0.75;
    const base = SLOT_PAY[line[0]]?.[matchCount];
    if (matchCount >= 3 && base) {
      const mult = Math.round(base * vol.payMultiplier) * payMultiplier;
      totalMult += mult;
      winLines.push({ symbol: line[0], count: matchCount, mult, row: rowIdx });
    }
  }
  let scatter = 0;
  reels.forEach((col) => col.forEach((symbol) => { if (symbol === "🍀") scatter += 1; }));
  if (scatter >= 3) {
    const baseMult = scatter === 3 ? 5 : scatter === 4 ? 15 : 50;
    const scatterMult = Math.round(baseMult * vol.payMultiplier);
    totalMult += scatterMult;
    winLines.push({ symbol: "🍀", count: scatter, mult: scatterMult, scatter: true });
  }
  return {
    payout: totalMult > 0 ? payoutOf(bet, totalMult) : 0,
    multiplier: totalMult,
    details: { reels, winLines, volatility, reelCount, rowCount },
  };
}

function sicboResult(bet: number, params: Record<string, unknown>) {
  const betType = String(params.betType ?? "big");
  const dice = [randomInt(1, 7), randomInt(1, 7), randomInt(1, 7)];
  const total = dice[0] + dice[1] + dice[2];
  const triple = dice[0] === dice[1] && dice[1] === dice[2];
  const pair = dice[0] === dice[1] || dice[1] === dice[2] || dice[0] === dice[2];
  const table: Record<string, number> = {
    small: 2, big: 2, odd: 2, even: 2, triple: 30, double: 10,
    specific4: 60, specific17: 60, specific5: 30, specific16: 30, specific6: 18, specific15: 18,
    specific7: 12, specific14: 12, specific8: 8, specific13: 8, specific9: 7, specific12: 7, specific10: 6, specific11: 6,
  };
  if (!(betType in table)) throw new ApiError(400, "Unknown Sicbo bet.");
  let won = false;
  if (betType === "small") won = total >= 4 && total <= 10 && !triple;
  else if (betType === "big") won = total >= 11 && total <= 17 && !triple;
  else if (betType === "odd") won = total % 2 === 1;
  else if (betType === "even") won = total % 2 === 0;
  else if (betType === "triple") won = triple;
  else if (betType === "double") won = pair;
  else if (betType.startsWith("specific")) won = total === Number(betType.slice(8));
  const mult = won ? table[betType] : 0;
  return { payout: won ? payoutOf(bet, mult) : 0, multiplier: mult, details: { dice, total, betType, won } };
}

function baccaratDeal() {
  const player = [bjCard(), bjCard()];
  const banker = [bjCard(), bjCard()];
  const value = (card: Card) => {
    if (["10", "J", "Q", "K"].includes(card.value)) return 0;
    if (card.value === "A") return 1;
    return Number(card.value);
  };
  const hand = (cards: Card[]) => cards.reduce((sum, card) => sum + value(card), 0) % 10;
  let pVal = hand(player);
  let bVal = hand(banker);
  let playerThird: Card | null = null;
  if (pVal < 8 && bVal < 8) {
    if (pVal <= 5) {
      playerThird = bjCard();
      player.push(playerThird);
      pVal = hand(player);
    }
    if (playerThird === null) {
      if (bVal <= 5) banker.push(bjCard());
    } else {
      const third = value(playerThird);
      let draw = false;
      if (bVal <= 2) draw = true;
      else if (bVal === 3 && third !== 8) draw = true;
      else if (bVal === 4 && [2, 3, 4, 5, 6, 7].includes(third)) draw = true;
      else if (bVal === 5 && [4, 5, 6, 7].includes(third)) draw = true;
      else if (bVal === 6 && [6, 7].includes(third)) draw = true;
      if (draw) banker.push(bjCard());
    }
    bVal = hand(banker);
  }
  return { player, banker, pVal, bVal };
}

function baccaratResult(bet: number, params: Record<string, unknown>) {
  const betType = String(params.betType ?? "player");
  const dealt = baccaratDeal();
  const mults: Record<string, number> = { player: 2, banker: 1.95, tie: 9, playerPair: 12, bankerPair: 12 };
  if (!(betType in mults)) throw new ApiError(400, "Unknown Baccarat bet.");
  const outcome = dealt.pVal > dealt.bVal ? "player" : dealt.bVal > dealt.pVal ? "banker" : "tie";
  let mult = 0;
  if (betType === "player" || betType === "banker" || betType === "tie") mult = outcome === betType ? mults[betType] : 0;
  if (betType === "playerPair" && dealt.player[0].value === dealt.player[1].value) mult = 12;
  if (betType === "bankerPair" && dealt.banker[0].value === dealt.banker[1].value) mult = 12;
  return {
    payout: mult > 0 ? payoutOf(bet, mult) : 0,
    multiplier: mult,
    details: { ...dealt, betType, outcome, won: mult > 0 },
  };
}

function dragonTigerResult(bet: number, params: Record<string, unknown>) {
  const betType = String(params.betType ?? "dragon");
  const dragon = dtCard();
  const tiger = dtCard();
  const outcome = (dragon.numValue ?? 0) > (tiger.numValue ?? 0) ? "dragon" : (tiger.numValue ?? 0) > (dragon.numValue ?? 0) ? "tiger" : "tie";
  const mults: Record<string, number> = { dragon: 2, tiger: 2, tie: 8 };
  if (!(betType in mults)) throw new ApiError(400, "Unknown Dragon Tiger bet.");
  const won = outcome === betType;
  const mult = won ? mults[betType] : 0;
  return { payout: won ? payoutOf(bet, mult) : 0, multiplier: mult, details: { dragon, tiger, outcome, betType, won } };
}

const SCRATCH: Record<string, { price: number; symbols: string[]; prizes: Record<string, number>; winChance: number; jackpotChance: number }> = {
  classic: { price: 10, symbols: ["DIA", "STAR", "CLUB", "BELL", "TARG", "CHER"], prizes: { DIA: 100, STAR: 50, CLUB: 25, BELL: 15, TARG: 10, CHER: 5 }, winChance: 0.25, jackpotChance: 0.02 },
  lucky7: { price: 25, symbols: ["7", "COIN", "SLOT", "SUN", "CASH", "DICE"], prizes: { "7": 500, COIN: 200, SLOT: 100, SUN: 50, CASH: 25, DICE: 10 }, winChance: 0.2, jackpotChance: 0.01 },
  emerald: { price: 35, symbols: ["EMER", "TREE", "LEAF", "KIWI", "APPL", "HERB"], prizes: { EMER: 700, TREE: 350, LEAF: 175, KIWI: 70, APPL: 35, HERB: 15 }, winChance: 0.18, jackpotChance: 0.008 },
  diamond: { price: 50, symbols: ["DIAM", "CROWN", "RING", "CUP", "SPARK", "MOON"], prizes: { DIAM: 2500, CROWN: 1000, RING: 500, CUP: 200, SPARK: 100, MOON: 50 }, winChance: 0.15, jackpotChance: 0.005 },
  ruby: { price: 75, symbols: ["HEART", "ROSE", "RUBY", "BOW", "DOT", "WINE"], prizes: { HEART: 5000, ROSE: 2000, RUBY: 1000, BOW: 500, DOT: 250, WINE: 100 }, winChance: 0.12, jackpotChance: 0.003 },
  jackpot: { price: 100, symbols: ["JACK", "MEGA", "KING", "FIRE", "BOLT", "NOVA"], prizes: { JACK: 10000, MEGA: 5000, KING: 2500, FIRE: 1000, BOLT: 500, NOVA: 250 }, winChance: 0.08, jackpotChance: 0.001 },
};

function scratchResult(cardType: string) {
  const config = SCRATCH[cardType];
  if (!config) throw new ApiError(400, "Unknown scratch card.");
  const grid: Array<{ symbol: string; isWin: boolean }> = [];
  const willWin = randomUnit() < config.winChance;
  if (willWin) {
    const prizeSymbols = Object.keys(config.prizes);
    let selected = prizeSymbols[prizeSymbols.length - 1];
    if (randomUnit() < config.jackpotChance / config.winChance) selected = prizeSymbols[0];
    else {
      const weights = prizeSymbols.map((_, i) => 3 ** i);
      let rand = randomUnit() * weights.reduce((a, b) => a + b, 0);
      for (let i = 0; i < weights.length; i += 1) {
        rand -= weights[i];
        if (rand <= 0) {
          selected = prizeSymbols[i];
          break;
        }
      }
    }
    const positions = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    const winPositions: number[] = [];
    for (let i = 0; i < 3; i += 1) winPositions.push(positions.splice(randomInt(0, positions.length), 1)[0]);
    for (let i = 0; i < 9; i += 1) {
      if (winPositions.includes(i)) grid.push({ symbol: selected, isWin: true });
      else {
        const others = config.symbols.filter((symbol) => symbol !== selected);
        grid.push({ symbol: pick(others), isWin: false });
      }
    }
  } else {
    const used: Record<string, number> = {};
    for (let i = 0; i < 9; i += 1) {
      let symbol = pick(config.symbols);
      let attempts = 0;
      while ((used[symbol] ?? 0) >= 2 && attempts < 20) {
        symbol = pick(config.symbols);
        attempts += 1;
      }
      used[symbol] = (used[symbol] ?? 0) + 1;
      grid.push({ symbol, isWin: false });
    }
  }
  const counts: Record<string, number> = {};
  grid.forEach((cell) => { counts[cell.symbol] = (counts[cell.symbol] ?? 0) + 1; });
  let prize = 0;
  let symbol = "";
  for (const [name, value] of Object.entries(config.prizes)) {
    if ((counts[name] ?? 0) >= 3) {
      prize = value;
      symbol = name;
      break;
    }
  }
  return { price: config.price, grid, prize, symbol, won: prize > 0, multiplier: prize / config.price };
}

function crashPoint(): number {
  const r = randomUnit();
  if (r < 0.01) return 1;
  return Math.min(10000, Math.max(1, Math.floor((0.97 / (1 - r)) * 100) / 100));
}

function crashMult(elapsedMs: number, fast: boolean): number {
  const speed = fast ? 0.15 : 0.08;
  return Math.max(1, Math.floor(Math.exp(speed * (elapsedMs / 1000)) * 100) / 100);
}

function minesMult(safe: number, mines: number, total: number): number {
  if (safe <= 0) return 1;
  let probability = 1;
  for (let i = 0; i < safe; i += 1) {
    const remainingSafe = total - mines - i;
    if (remainingSafe <= 0) break;
    probability *= remainingSafe / (total - i);
  }
  return (1 / probability) * 0.97;
}

type RoundRow = {
  id: string;
  game: string;
  status: string;
  bet: number;
  payout: number;
  multiplier: string | number | null;
  details: Record<string, unknown>;
};

async function activeRound(tx: Queryable, userId: string, game: string): Promise<RoundRow | null> {
  const rows = await tx.query<RoundRow>(
    `select id, game, status, bet, payout, multiplier, details from game_rounds
     where user_id = $1 and game = $2 and status = 'active' order by created_at desc limit 1 for update`,
    [userId, game],
  );
  return rows[0] ?? null;
}

async function saveRound(tx: Queryable, round: RoundRow) {
  await tx.query(
    `update game_rounds set status = $2, payout = $3, multiplier = $4, details = $5::jsonb,
     settled_at = case when $2 = 'active' then settled_at else now() end where id = $1`,
    [round.id, round.status, round.payout, round.multiplier, JSON.stringify(round.details)],
  );
}

function publicCrash(round: RoundRow | null, balance: number, now: number) {
  if (!round) return { status: "idle", balance, multiplier: 1, crashPoint: null, payout: 0, bet: 0, startedAt: null, serverNow: now };
  const details = round.details as { crashPoint: number; startedAt: number; crashAt: number; fast: boolean };
  if (round.status === "active") {
    const live = Math.min(crashMult(now - details.startedAt, details.fast), details.crashPoint);
    return {
      roundId: round.id, status: "running", bet: Number(round.bet), startedAt: details.startedAt, serverNow: now,
      multiplier: live, crashPoint: null, payout: 0, balance, fast: details.fast,
    };
  }
  return {
    roundId: round.id,
    status: round.status === "cashed_out" ? "cashed_out" : "crashed",
    bet: Number(round.bet), startedAt: details.startedAt, serverNow: now,
    multiplier: Number(round.multiplier ?? details.crashPoint), crashPoint: details.crashPoint,
    payout: Number(round.payout), balance, fast: details.fast,
  };
}

async function settleCrashIfDue(tx: Queryable, round: RoundRow, now: number): Promise<RoundRow> {
  const details = round.details as { crashAt: number; crashPoint: number };
  if (round.status !== "active" || now < details.crashAt) return round;
  const next = { ...round, status: "lost", payout: 0, multiplier: details.crashPoint };
  await saveRound(tx, next);
  return next;
}

function rankOf(card: Card): number {
  return typeof card.rank === "number" ? card.rank : 0;
}

function evaluateVideoPoker(cards: Card[]) {
  const ranks = cards.map((card) => rankOf(card)).sort((a, b) => a - b);
  const suits = cards.map((card) => card.suit);
  const values = cards.map((card) => card.value);
  const flush = suits.every((suit) => suit === suits[0]);
  const straight = ranks.every((rank, i) => i === 0 || rank === ranks[i - 1] + 1) || ranks.join(",") === "2,3,4,5,14";
  const royal = ranks.join(",") === "10,11,12,13,14";
  const counts: Record<string, number> = {};
  values.forEach((value) => { counts[value] = (counts[value] ?? 0) + 1; });
  const countVals = Object.values(counts).sort((a, b) => b - a);
  if (royal && flush) return { name: "Royal Flush", mult: 250 };
  if (straight && flush) return { name: "Straight Flush", mult: 50 };
  if (countVals[0] === 4) return { name: "Four of a Kind", mult: 25 };
  if (countVals[0] === 3 && countVals[1] === 2) return { name: "Full House", mult: 9 };
  if (flush) return { name: "Flush", mult: 6 };
  if (straight) return { name: "Straight", mult: 4 };
  if (countVals[0] === 3) return { name: "Three of a Kind", mult: 3 };
  if (countVals[0] === 2 && countVals[1] === 2) return { name: "Two Pair", mult: 2 };
  if (countVals[0] === 2) {
    const pair = Object.entries(counts).find(([, count]) => count === 2)?.[0];
    if (pair && ["J", "Q", "K", "A"].includes(pair)) return { name: "Jacks or Better", mult: 1 };
  }
  return { name: "No Win", mult: 0 };
}

function evaluateThree(cards: Card[]) {
  const ranks = cards.map((card) => rankOf(card)).sort((a, b) => b - a);
  const flush = cards.every((card) => card.suit === cards[0].suit);
  const straight = (ranks[0] - ranks[1] === 1 && ranks[1] - ranks[2] === 1) || ranks.join(",") === "14,3,2";
  const counts: Record<string, number> = {};
  cards.forEach((card) => { counts[card.value] = (counts[card.value] ?? 0) + 1; });
  const countVals = Object.values(counts).sort((a, b) => b - a);
  if (straight && flush) return { name: "Straight Flush", rank: 8, high: ranks[0] };
  if (countVals[0] === 3) return { name: "Three of a Kind", rank: 7, high: ranks[0] };
  if (straight) return { name: "Straight", rank: 6, high: ranks[0] };
  if (flush) return { name: "Flush", rank: 5, high: ranks[0] };
  if (countVals[0] === 2) return { name: "Pair", rank: 4, high: ranks[0] };
  return { name: "High Card", rank: 3, high: Math.max(...ranks) };
}

function compareThree(player: Card[], dealer: Card[]) {
  const p = evaluateThree(player);
  const d = evaluateThree(dealer);
  if (p.rank !== d.rank) return p.rank > d.rank ? 1 : -1;
  const pr = player.map((card) => rankOf(card)).sort((a, b) => b - a);
  const dr = dealer.map((card) => rankOf(card)).sort((a, b) => b - a);
  for (let i = 0; i < 3; i += 1) {
    if (pr[i] > dr[i]) return 1;
    if (pr[i] < dr[i]) return -1;
  }
  return 0;
}

const HILO_TYPES: Record<string, { mult?: number; calc: (curr: Card, next: Card) => boolean }> = {
  higher: { calc: (curr, next) => (next.numValue ?? 0) > (curr.numValue ?? 0) },
  lower: { calc: (curr, next) => (next.numValue ?? 0) < (curr.numValue ?? 0) },
  same: { mult: 12, calc: (curr, next) => next.numValue === curr.numValue },
  red: { calc: (_c, next) => next.suit === "♥" || next.suit === "♦" },
  black: { calc: (_c, next) => next.suit === "♠" || next.suit === "♣" },
  hearts: { mult: 4, calc: (_c, next) => next.suit === "♥" },
  diamonds: { mult: 4, calc: (_c, next) => next.suit === "♦" },
  spades: { mult: 4, calc: (_c, next) => next.suit === "♠" },
  clubs: { mult: 4, calc: (_c, next) => next.suit === "♣" },
  odd: { calc: (_c, next) => (next.numValue ?? 0) % 2 === 1 },
  even: { calc: (_c, next) => (next.numValue ?? 0) % 2 === 0 },
  face: { mult: 4, calc: (_c, next) => (next.numValue ?? 0) >= 11 },
  ace: { mult: 13, calc: (_c, next) => next.numValue === 1 },
};

function hiloDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    BJ_VALUES.forEach((value, index) => deck.push({ suit, value, numValue: index + 1, id: `${suit}${value}` }));
  }
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = randomInt(0, i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function hiloMult(type: string, card: Card): number {
  const spec = HILO_TYPES[type];
  if (!spec) throw new ApiError(400, "Unknown HiLo bet.");
  if (spec.mult) return spec.mult;
  if (type === "higher") {
    const above = 13 - (card.numValue ?? 0);
    return above > 0 ? Math.max(1.05, (13 / above) * 0.97) : 13;
  }
  if (type === "lower") {
    const below = (card.numValue ?? 0) - 1;
    return below > 0 ? Math.max(1.05, (13 / below) * 0.97) : 13;
  }
  return 2;
}

const TOWER: Record<string, { cols: number; safes: number }> = {
  easy: { cols: 4, safes: 3 },
  medium: { cols: 3, safes: 2 },
  hard: { cols: 3, safes: 1 },
  extreme: { cols: 4, safes: 1 },
};

function towerMult(difficulty: string, row: number): number {
  const spec = TOWER[difficulty];
  return (spec.cols / spec.safes * 0.98) ** row;
}

const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

function tttWinner(board: Array<string | null>) {
  for (const line of LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return { winner: board[a], line };
  }
  return null;
}

function tttAi(board: Array<string | null>, difficulty: string): number | null {
  const empty = board.map((cell, i) => (cell === null ? i : null)).filter((i): i is number => i !== null);
  if (empty.length === 0) return null;
  const wins = (mark: string) => empty.find((idx) => {
    const next = [...board];
    next[idx] = mark;
    return tttWinner(next)?.winner === mark;
  });
  if (difficulty === "easy" && randomUnit() < 0.7) return pick(empty);
  const win = wins("O");
  if (win !== undefined) return win;
  const block = wins("X");
  if (block !== undefined) return block;
  if (difficulty === "easy") return pick(empty);
  if (difficulty === "medium") {
    if (randomUnit() < 0.5) return pick(empty);
    if (board[4] === null) return 4;
    const corners = [0, 2, 6, 8].filter((i) => board[i] === null);
    if (corners.length) return pick(corners);
    return pick(empty);
  }
  const score = (squares: Array<string | null>, maximizing: boolean, alpha: number, beta: number): number => {
    const winner = tttWinner(squares);
    if (winner?.winner === "O") return 10;
    if (winner?.winner === "X") return -10;
    if (squares.every((cell) => cell !== null)) return 0;
    if (maximizing) {
      let best = -Infinity;
      for (let i = 0; i < 9; i += 1) {
        if (squares[i] === null) {
          squares[i] = "O";
          best = Math.max(best, score(squares, false, alpha, beta));
          squares[i] = null;
          alpha = Math.max(alpha, best);
          if (beta <= alpha) break;
        }
      }
      return best;
    }
    let best = Infinity;
    for (let i = 0; i < 9; i += 1) {
      if (squares[i] === null) {
        squares[i] = "X";
        best = Math.min(best, score(squares, true, alpha, beta));
        squares[i] = null;
        beta = Math.min(beta, best);
        if (beta <= alpha) break;
      }
    }
    return best;
  };
  let bestMove = empty[0];
  let bestScore = -Infinity;
  for (const idx of empty) {
    const next = [...board];
    next[idx] = "O";
    const value = score(next, false, -Infinity, Infinity);
    if (value > bestScore) {
      bestScore = value;
      bestMove = idx;
    }
  }
  return bestMove;
}

function bjPublic(details: Record<string, unknown>, reveal: boolean) {
  const dealer = details.dealer as Card[];
  return {
    player: details.player,
    split: details.split,
    dealer: reveal ? dealer : dealer.map((card, i) => (i === 1 ? { hidden: true } : card)),
    phase: details.phase,
    activeHand: details.activeHand,
    bet: details.bet,
    result: details.result ?? null,
  };
}

export async function casinoState(userId: string, game: string) {
  const now = Date.now();
  return withTransaction(async (tx) => {
    const round = await activeRound(tx, userId, game);
    const balance = await balanceOf(tx, userId);
    if (game === "crash") {
      if (!round) {
        const last = await tx.query<RoundRow>(
          `select id, game, status, bet, payout, multiplier, details from game_rounds
           where user_id = $1 and game = 'crash' order by created_at desc limit 1`,
          [userId],
        );
        return publicCrash(last[0] ?? null, balance, now);
      }
      const settled = await settleCrashIfDue(tx, round, now);
      return publicCrash(settled, balance, now);
    }
    if (!round) return { status: "idle", balance };
    if (game === "lumen") {
      const details = round.details as { difficulty: LumenLevel; steps: number; lanes: number };
      const survive = LUMEN_LEVELS[details.difficulty].survive;
      return {
        status: round.status,
        balance,
        roundId: round.id,
        bet: Number(round.bet),
        difficulty: details.difficulty,
        steps: details.steps,
        lanes: details.lanes,
        multiplier: lumenMultiplier(details.steps, survive),
        nextMultiplier: lumenMultiplier(details.steps + 1, survive),
      };
    }
    return { status: round.status, balance, roundId: round.id, bet: Number(round.bet) };
  });
}

export async function casinoPlay(userId: string, body: Record<string, unknown>) {
  const game = String(body.game ?? "");
  const action = String(body.action ?? "play");
  const key = typeof body.idempotencyKey === "string" && body.idempotencyKey.length >= 8
    ? body.idempotencyKey
    : crypto.randomUUID();
  const params = (body.params && typeof body.params === "object" ? body.params : {}) as Record<string, unknown>;

  const instantGames = new Set(["dice", "limbo", "coinflip", "keno", "slots", "sicbo", "baccarat", "dragontiger", "scratchcards", "plinko", "boxes", "coins"]);
  if (action === "play" && instantGames.has(game)) {
    if (game === "scratchcards") {
      const cardType = String(params.cardType ?? "classic");
      const built = scratchResult(cardType);
      return settleInstant(userId, game, built.price, key, () => ({
        payout: built.prize,
        multiplier: built.multiplier,
        details: { grid: built.grid, prize: built.prize, symbol: built.symbol, won: built.won, cardType },
      }));
    }
    const bet = intBet(body.bet);
    const builders: Record<string, () => { payout: number; multiplier: number; details: Record<string, unknown> }> = {
      dice: () => diceResult(bet, params),
      limbo: () => limboResult(bet, params),
      coinflip: () => coinResult(bet, params),
      keno: () => kenoResult(bet, params),
      slots: () => slotsResult(bet, params),
      sicbo: () => sicboResult(bet, params),
      baccarat: () => baccaratResult(bet, params),
      dragontiger: () => dragonTigerResult(bet, params),
      plinko: () => plinkoResult(bet, params),
      boxes: () => boxesResult(bet, params),
      coins: () => coinsResult(bet, params),
    };
    const build = builders[game];
    if (!build) throw new ApiError(400, "That game needs a round action.");
    return settleInstant(userId, game, bet, key, build);
  }

  return withTransaction(async (tx) => {
    const now = Date.now();
    if (game === "crash" && action === "start") {
      const bet = intBet(body.bet);
      const existing = await activeRound(tx, userId, "crash");
      if (existing) throw new ApiError(409, "A Crash round is already running.");
      const fast = params.fastMode === true;
      const point = crashPoint();
      const startedAt = now;
      const speed = fast ? 0.15 : 0.08;
      const crashAt = startedAt + (Math.log(Math.max(point, 1.0001)) / speed) * 1000;
      const roundId = crypto.randomUUID();
      await debitBet(tx, userId, bet, "crash", roundId, key);
      if (point <= 1) {
        await insertRound(tx, roundId, userId, "crash", bet, "lost", 0, 1, { crashPoint: 1, startedAt, crashAt: startedAt, fast });
        return publicCrash({ id: roundId, game, status: "lost", bet, payout: 0, multiplier: 1, details: { crashPoint: 1, startedAt, crashAt: startedAt, fast } }, await balanceOf(tx, userId), now);
      }
      await insertRound(tx, roundId, userId, "crash", bet, "active", 0, 1, { crashPoint: point, startedAt, crashAt, fast });
      return publicCrash({ id: roundId, game, status: "active", bet, payout: 0, multiplier: 1, details: { crashPoint: point, startedAt, crashAt, fast } }, await balanceOf(tx, userId), now);
    }
    if (game === "crash" && action === "cashout") {
      const round = await activeRound(tx, userId, "crash");
      if (!round) throw new ApiError(409, "No Crash round is running.");
      const settled = await settleCrashIfDue(tx, round, now);
      if (settled.status !== "active") return publicCrash(settled, await balanceOf(tx, userId), now);
      const details = settled.details as { startedAt: number; crashPoint: number; fast: boolean };
      const mult = crashMult(now - details.startedAt, details.fast);
      if (mult >= details.crashPoint) {
        const lost = { ...settled, status: "lost", payout: 0, multiplier: details.crashPoint };
        await saveRound(tx, lost);
        return publicCrash(lost, await balanceOf(tx, userId), now);
      }
      const payout = payoutOf(Number(settled.bet), Math.max(1, mult));
      const balance = await creditPayout(tx, userId, payout, "crash", settled.id);
      const won = { ...settled, status: "cashed_out", payout, multiplier: mult };
      await saveRound(tx, won);
      return publicCrash(won, balance, now);
    }

    if (game === "mines" && action === "start") {
      const bet = intBet(body.bet);
      const gridSize = [3, 4, 5, 6].includes(Number(params.gridSize)) ? Number(params.gridSize) : 5;
      const total = gridSize * gridSize;
      const mines = Number(params.mines ?? 3);
      if (!Number.isInteger(mines) || mines < 1 || mines >= total) throw new ApiError(400, "Invalid mine count.");
      if (await activeRound(tx, userId, "mines")) throw new ApiError(409, "A Mines round is already open.");
      const positions = new Set<number>();
      while (positions.size < mines) positions.add(randomInt(0, total));
      const roundId = crypto.randomUUID();
      await debitBet(tx, userId, bet, "mines", roundId, key);
      const details = { gridSize, mines, total, positions: [...positions], revealed: [] as number[] };
      await insertRound(tx, roundId, userId, "mines", bet, "active", 0, 1, details);
      return { roundId, status: "active", bet, balance: await balanceOf(tx, userId), gridSize, mines, revealed: [], multiplier: 1, minePositions: null };
    }
    if (game === "mines" && (action === "reveal" || action === "cashout")) {
      const round = await activeRound(tx, userId, "mines");
      if (!round) throw new ApiError(409, "No Mines round is open.");
      const details = round.details as { gridSize: number; mines: number; total: number; positions: number[]; revealed: number[] };
      if (action === "reveal") {
        const cell = Number(params.cell);
        if (!Number.isInteger(cell) || cell < 0 || cell >= details.total) throw new ApiError(400, "Invalid tile.");
        if (details.revealed.includes(cell)) throw new ApiError(400, "That tile is already open.");
        if (details.positions.includes(cell)) {
          const lost = { ...round, status: "lost", payout: 0, multiplier: 0, details: { ...details, hit: cell } };
          await saveRound(tx, lost);
          return { status: "lost", balance: await balanceOf(tx, userId), revealed: details.revealed, hit: cell, minePositions: details.positions, payout: 0, multiplier: 0, bet: Number(round.bet) };
        }
        details.revealed = [...details.revealed, cell];
        const mult = minesMult(details.revealed.length, details.mines, details.total);
        if (details.revealed.length >= details.total - details.mines) {
          const payout = payoutOf(Number(round.bet), mult);
          const balance = await creditPayout(tx, userId, payout, "mines", round.id);
          await saveRound(tx, { ...round, status: "won", payout, multiplier: mult, details });
          return { status: "won", balance, revealed: details.revealed, minePositions: details.positions, payout, multiplier: mult, bet: Number(round.bet) };
        }
        await saveRound(tx, { ...round, details, multiplier: mult });
        return { status: "active", balance: await balanceOf(tx, userId), revealed: details.revealed, multiplier: mult, nextMultiplier: minesMult(details.revealed.length + 1, details.mines, details.total), bet: Number(round.bet), minePositions: null };
      }
      if (details.revealed.length < 1) throw new ApiError(400, "Reveal a safe tile before cashing out.");
      const mult = minesMult(details.revealed.length, details.mines, details.total);
      const payout = payoutOf(Number(round.bet), mult);
      const balance = await creditPayout(tx, userId, payout, "mines", round.id);
      await saveRound(tx, { ...round, status: "cashed_out", payout, multiplier: mult, details });
      return { status: "cashed_out", balance, revealed: details.revealed, minePositions: details.positions, payout, multiplier: mult, bet: Number(round.bet) };
    }

    if (game === "tower" && action === "start") {
      const bet = intBet(body.bet);
      const difficulty = typeof params.difficulty === "string" && TOWER[params.difficulty] ? params.difficulty : "medium";
      if (await activeRound(tx, userId, "tower")) throw new ApiError(409, "A Tower round is already open.");
      const spec = TOWER[difficulty];
      const rows = Array.from({ length: 9 }, () => {
        const safe = new Set<number>();
        while (safe.size < spec.safes) safe.add(randomInt(0, spec.cols));
        return [...safe];
      });
      const roundId = crypto.randomUUID();
      await debitBet(tx, userId, bet, "tower", roundId, key);
      await insertRound(tx, roundId, userId, "tower", bet, "active", 0, 1, { difficulty, rows, currentRow: 0, picks: [] });
      return { status: "active", balance: await balanceOf(tx, userId), currentRow: 0, multiplier: 1, cols: spec.cols };
    }
    if (game === "tower" && (action === "pick" || action === "cashout")) {
      const round = await activeRound(tx, userId, "tower");
      if (!round) throw new ApiError(409, "No Tower round is open.");
      const details = round.details as { difficulty: string; rows: number[][]; currentRow: number; picks: number[] };
      if (action === "pick") {
        const col = Number(params.col);
        const spec = TOWER[details.difficulty];
        if (!Number.isInteger(col) || col < 0 || col >= spec.cols) throw new ApiError(400, "Invalid tower tile.");
        const safe = details.rows[details.currentRow].includes(col);
        details.picks = [...details.picks, col];
        if (!safe) {
          await saveRound(tx, { ...round, status: "lost", payout: 0, multiplier: 0, details: { ...details, rows: details.rows } });
          return { status: "lost", balance: await balanceOf(tx, userId), rows: details.rows, picks: details.picks, currentRow: details.currentRow, payout: 0 };
        }
        details.currentRow += 1;
        const mult = towerMult(details.difficulty, details.currentRow);
        if (details.currentRow >= 9) {
          const payout = payoutOf(Number(round.bet), mult);
          const balance = await creditPayout(tx, userId, payout, "tower", round.id);
          await saveRound(tx, { ...round, status: "won", payout, multiplier: mult, details });
          return { status: "won", balance, rows: details.rows, picks: details.picks, currentRow: details.currentRow, payout, multiplier: mult };
        }
        await saveRound(tx, { ...round, details, multiplier: mult });
        return { status: "active", balance: await balanceOf(tx, userId), currentRow: details.currentRow, multiplier: mult, safe: true, col };
      }
      if (details.currentRow < 1) throw new ApiError(400, "Climb at least one row before cashing out.");
      const mult = towerMult(details.difficulty, details.currentRow);
      const payout = payoutOf(Number(round.bet), mult);
      const balance = await creditPayout(tx, userId, payout, "tower", round.id);
      await saveRound(tx, { ...round, status: "cashed_out", payout, multiplier: mult, details });
      return { status: "cashed_out", balance, rows: details.rows, payout, multiplier: mult, currentRow: details.currentRow };
    }

    if (game === "hilo" && action === "start") {
      const bet = intBet(body.bet);
      if (await activeRound(tx, userId, "hilo")) throw new ApiError(409, "A HiLo round is already open.");
      const deck = hiloDeck();
      const current = deck.pop()!;
      const roundId = crypto.randomUUID();
      await debitBet(tx, userId, bet, "hilo", roundId, key);
      await insertRound(tx, roundId, userId, "hilo", bet, "active", 0, 1, { deck, current, multiplier: 1, streak: 0 });
      return { status: "active", balance: await balanceOf(tx, userId), current, multiplier: 1, streak: 0 };
    }
    if (game === "hilo" && (action === "guess" || action === "cashout")) {
      const round = await activeRound(tx, userId, "hilo");
      if (!round) throw new ApiError(409, "No HiLo round is open.");
      const details = round.details as { deck: Card[]; current: Card; multiplier: number; streak: number };
      if (action === "cashout") {
        if (details.streak < 1) throw new ApiError(400, "Make a correct guess before cashing out.");
        const payout = payoutOf(Number(round.bet), details.multiplier);
        const balance = await creditPayout(tx, userId, payout, "hilo", round.id);
        await saveRound(tx, { ...round, status: "cashed_out", payout, multiplier: details.multiplier, details });
        return { status: "cashed_out", balance, payout, multiplier: details.multiplier, current: details.current };
      }
      const type = String(params.betType ?? "higher");
      if (details.deck.length < 10) details.deck = hiloDeck();
      const next = details.deck.pop()!;
      const step = hiloMult(type, details.current);
      const won = HILO_TYPES[type].calc(details.current, next);
      if (!won) {
        await saveRound(tx, { ...round, status: "lost", payout: 0, multiplier: 0, details: { ...details, next } });
        return { status: "lost", balance: await balanceOf(tx, userId), current: details.current, next, won: false, payout: 0 };
      }
      details.current = next;
      details.multiplier *= step;
      details.streak += 1;
      await saveRound(tx, { ...round, details, multiplier: details.multiplier });
      return { status: "active", balance: await balanceOf(tx, userId), current: details.current, next, won: true, multiplier: details.multiplier, streak: details.streak, step };
    }

    if (game === "war" && action === "start") {
      const bet = intBet(body.bet);
      if (await activeRound(tx, userId, "war")) throw new ApiError(409, "A War round is already open.");
      const player = warCard();
      const dealer = warCard([player]);
      const roundId = crypto.randomUUID();
      await debitBet(tx, userId, bet, "war", roundId, key);
      if (player.numValue === dealer.numValue) {
        await insertRound(tx, roundId, userId, "war", bet, "active", 0, 0, { player, dealer, phase: "war" });
        return { status: "war", balance: await balanceOf(tx, userId), player, dealer, bet };
      }
      const won = (player.numValue ?? 0) > (dealer.numValue ?? 0);
      const payout = won ? payoutOf(bet, 1.95) : 0;
      const balance = await creditPayout(tx, userId, payout, "war", roundId);
      await insertRound(tx, roundId, userId, "war", bet, won ? "won" : "lost", payout, won ? 1.95 : 0, { player, dealer });
      return { status: won ? "won" : "lost", balance, player, dealer, payout, multiplier: won ? 1.95 : 0 };
    }
    if (game === "war" && (action === "war" || action === "surrender")) {
      const round = await activeRound(tx, userId, "war");
      if (!round) throw new ApiError(409, "No War decision is open.");
      const details = round.details as { player: Card; dealer: Card };
      if (action === "surrender") {
        const payout = payoutOf(Number(round.bet), 0.5);
        const balance = await creditPayout(tx, userId, payout, "war", round.id);
        await saveRound(tx, { ...round, status: "cashed_out", payout, multiplier: 0.5 });
        return { status: "surrender", balance, payout, player: details.player, dealer: details.dealer };
      }
      const bet = Number(round.bet);
      await debitBet(tx, userId, bet, "war", round.id, key);
      const burns = { player: [warCard(), warCard(), warCard()], dealer: [warCard(), warCard(), warCard()] };
      const player = warCard();
      const dealer = warCard([player]);
      const won = (player.numValue ?? 0) >= (dealer.numValue ?? 0);
      const payout = won ? payoutOf(bet * 2, 3.8) : 0;
      const balance = await creditPayout(tx, userId, payout, "war", round.id);
      await saveRound(tx, { ...round, status: won ? "won" : "lost", payout, multiplier: won ? 3.8 : 0, details: { ...details, burns, player, dealer } });
      return { status: won ? "warWin" : "warLose", balance, player, dealer, burns, payout, multiplier: won ? 3.8 : 0 };
    }

    if (game === "videopoker" && action === "deal") {
      const bet = intBet(body.bet);
      if (await activeRound(tx, userId, "videopoker")) throw new ApiError(409, "A Video Poker hand is already open.");
      const cards = [vpCard(), vpCard(), vpCard(), vpCard(), vpCard()];
      const roundId = crypto.randomUUID();
      await debitBet(tx, userId, bet, "videopoker", roundId, key);
      await insertRound(tx, roundId, userId, "videopoker", bet, "active", 0, 0, { cards });
      return { status: "holding", balance: await balanceOf(tx, userId), cards };
    }
    if (game === "videopoker" && action === "draw") {
      const round = await activeRound(tx, userId, "videopoker");
      if (!round) throw new ApiError(409, "No Video Poker hand is open.");
      const held = Array.isArray(params.held) ? params.held.map(Boolean) : [];
      const details = round.details as { cards: Card[] };
      const cards = details.cards.map((card, i) => (held[i] ? card : vpCard()));
      const hand = evaluateVideoPoker(cards);
      const payout = hand.mult > 0 ? payoutOf(Number(round.bet), hand.mult) : 0;
      const balance = await creditPayout(tx, userId, payout, "videopoker", round.id);
      await saveRound(tx, { ...round, status: payout > 0 ? "won" : "lost", payout, multiplier: hand.mult, details: { cards, hand } });
      return { status: "ended", balance, cards, hand, payout };
    }

    if (game === "threecardpoker" && action === "deal") {
      const ante = intBet(body.bet);
      const pairPlus = Number(params.pairPlusBet ?? 0);
      if (!Number.isInteger(pairPlus) || pairPlus < 0) throw new ApiError(400, "Invalid Pair Plus bet.");
      const total = ante + pairPlus;
      if (await activeRound(tx, userId, "threecardpoker")) throw new ApiError(409, "A Three Card Poker hand is already open.");
      const player = [tcpCard(), tcpCard(), tcpCard()];
      const dealer = [tcpCard(), tcpCard(), tcpCard()];
      const roundId = crypto.randomUUID();
      await debitBet(tx, userId, total, "threecardpoker", roundId, key);
      await insertRound(tx, roundId, userId, "threecardpoker", total, "active", 0, 0, { ante, pairPlus, player, dealer });
      return { status: "decision", balance: await balanceOf(tx, userId), player, dealer };
    }
    if (game === "threecardpoker" && (action === "play" || action === "fold")) {
      const round = await activeRound(tx, userId, "threecardpoker");
      if (!round) throw new ApiError(409, "No Three Card Poker hand is open.");
      const details = round.details as { ante: number; pairPlus: number; player: Card[]; dealer: Card[] };
      const pHand = evaluateThree(details.player);
      const pairPays: Record<string, number> = { "Straight Flush": 40, "Three of a Kind": 30, Straight: 6, Flush: 3, Pair: 1 };
      let payout = 0;
      if (details.pairPlus > 0 && pairPays[pHand.name]) payout += details.pairPlus * (pairPays[pHand.name] + 1);
      if (action === "fold") {
        const balance = await creditPayout(tx, userId, payout, "threecardpoker", round.id);
        await saveRound(tx, { ...round, status: payout > 0 ? "won" : "lost", payout, multiplier: 0, details: { ...details, outcome: "fold" } });
        return { status: "ended", outcome: "fold", balance, player: details.player, dealer: details.dealer, payout, pHand };
      }
      await debitBet(tx, userId, details.ante, "threecardpoker", round.id, key);
      const dHand = evaluateThree(details.dealer);
      const qualifies = dHand.rank >= 4 || (dHand.rank === 3 && dHand.high >= 12);
      let outcome = "lose";
      if (!qualifies) {
        outcome = "dealer_dnq";
        payout += details.ante * 2;
      } else {
        const cmp = compareThree(details.player, details.dealer);
        if (cmp > 0) {
          outcome = "win";
          payout += details.ante * 4;
        } else if (cmp === 0) {
          outcome = "tie";
          payout += details.ante * 2;
        }
      }
      const balance = await creditPayout(tx, userId, payout, "threecardpoker", round.id);
      await saveRound(tx, { ...round, status: payout > Number(round.bet) ? "won" : "lost", payout, multiplier: 0, details: { ...details, outcome } });
      return { status: "ended", outcome, balance, player: details.player, dealer: details.dealer, payout, pHand, dHand, dealerQualifies: qualifies };
    }

    if (game === "blackjack" && action === "deal") {
      const bet = intBet(body.bet);
      if (await activeRound(tx, userId, "blackjack")) throw new ApiError(409, "A Blackjack hand is already open.");
      const player = [bjCard(), bjCard()];
      const dealer = [bjCard(), bjCard()];
      const roundId = crypto.randomUUID();
      await debitBet(tx, userId, bet, "blackjack", roundId, key);
      const details: Record<string, unknown> = { bet, player, dealer, split: [], phase: "playing", activeHand: 0, doubled: false };
      if (bjValue(player) === 21) {
        const push = bjValue(dealer) === 21;
        const payout = push ? bet : payoutOf(bet, 2.5);
        const balance = await creditPayout(tx, userId, payout, "blackjack", roundId);
        details.phase = "ended";
        details.result = { outcome: push ? "push" : "blackjack", mult: push ? 1 : 2.5, payout };
        await insertRound(tx, roundId, userId, "blackjack", bet, push ? "push" : "won", payout, push ? 1 : 2.5, details);
        return { status: "ended", balance, ...bjPublic(details, true), payout };
      }
      await insertRound(tx, roundId, userId, "blackjack", bet, "active", 0, 0, details);
      return { status: "playing", balance: await balanceOf(tx, userId), ...bjPublic(details, false) };
    }
    if (game === "blackjack" && ["hit", "stand", "double", "split"].includes(action)) {
      const round = await activeRound(tx, userId, "blackjack");
      if (!round) throw new ApiError(409, "No Blackjack hand is open.");
      const details = round.details as {
        bet: number; player: Card[]; dealer: Card[]; split: Card[]; phase: string; activeHand: number; doubled: boolean; splitBet?: boolean;
      };
      const finish = async (player: Card[], split: Card[], dealer: Card[]) => {
        let dCards = [...dealer];
        while (bjValue(dCards) < 17) dCards = [...dCards, bjCard()];
        const score = (cards: Card[]) => {
          const p = bjValue(cards);
          const d = bjValue(dCards);
          if (p > 21) return 0;
          if (d > 21 || p > d) return 2;
          if (p === d) return 1;
          return 0;
        };
        const mult = score(player) + (split.length ? score(split) : 0);
        const payout = payoutOf(details.bet, mult);
        const balance = await creditPayout(tx, userId, payout, "blackjack", round.id);
        const next = { ...details, player, split, dealer: dCards, phase: "ended", result: { mult, payout, pVal: bjValue(player), dVal: bjValue(dCards) } };
        await saveRound(tx, { ...round, status: payout > 0 ? "won" : "lost", payout, multiplier: mult, details: next });
        return { status: "ended", balance, ...bjPublic(next, true), payout };
      };
      if (action === "split") {
        if (details.player.length !== 2 || details.player[0].value !== details.player[1].value || details.split.length) {
          throw new ApiError(400, "This hand cannot be split.");
        }
        await debitBet(tx, userId, details.bet, "blackjack", round.id, key);
        const split = [details.player[1], bjCard()];
        const player = [details.player[0], bjCard()];
        details.player = player;
        details.split = split;
        details.splitBet = true;
        details.phase = bjValue(split) === 21 ? "playing" : "playing_split";
        details.activeHand = bjValue(split) === 21 ? 0 : 1;
        if (bjValue(player) === 21 && bjValue(split) === 21) return finish(player, split, details.dealer);
        await saveRound(tx, { ...round, details });
        return { status: details.phase, balance: await balanceOf(tx, userId), ...bjPublic(details, false) };
      }
      if (action === "double") {
        await debitBet(tx, userId, details.bet, "blackjack", round.id, key);
        details.bet *= 2;
        details.doubled = true;
        if (details.phase === "playing_split") {
          details.split = [...details.split, bjCard()];
          details.phase = "playing";
          details.activeHand = 0;
        } else {
          details.player = [...details.player, bjCard()];
        }
        if (bjValue(details.player) > 21 && details.split.length === 0) return finish(details.player, details.split, details.dealer);
        return finish(details.player, details.split, details.dealer);
      }
      if (action === "hit") {
        if (details.phase === "playing_split") {
          details.split = [...details.split, bjCard()];
          if (bjValue(details.split) >= 21) {
            details.phase = "playing";
            details.activeHand = 0;
          }
        } else {
          details.player = [...details.player, bjCard()];
          if (bjValue(details.player) > 21) {
            if (details.split.length) return finish(details.player, details.split, details.dealer);
            return finish(details.player, details.split, details.dealer);
          }
          if (bjValue(details.player) === 21) return finish(details.player, details.split, details.dealer);
        }
        await saveRound(tx, { ...round, details });
        return { status: details.phase, balance: await balanceOf(tx, userId), ...bjPublic(details, false) };
      }
      if (details.phase === "playing_split") {
        details.phase = "playing";
        details.activeHand = 0;
        if (bjValue(details.player) === 21) return finish(details.player, details.split, details.dealer);
        await saveRound(tx, { ...round, details });
        return { status: "playing", balance: await balanceOf(tx, userId), ...bjPublic(details, false) };
      }
      return finish(details.player, details.split, details.dealer);
    }

    if (game === "tictactoe" && action === "start") {
      const bet = intBet(body.bet);
      const difficulty = ["easy", "medium", "hard"].includes(String(params.difficulty)) ? String(params.difficulty) : "medium";
      if (await activeRound(tx, userId, "tictactoe")) throw new ApiError(409, "A Tic Tac Toe game is already open.");
      const roundId = crypto.randomUUID();
      await debitBet(tx, userId, bet, "tictactoe", roundId, key);
      await insertRound(tx, roundId, userId, "tictactoe", bet, "active", 0, 0, { board: Array(9).fill(null), difficulty });
      return { status: "playing", balance: await balanceOf(tx, userId), board: Array(9).fill(null), difficulty };
    }
    if (game === "tictactoe" && action === "move") {
      const round = await activeRound(tx, userId, "tictactoe");
      if (!round) throw new ApiError(409, "No Tic Tac Toe game is open.");
      const details = round.details as { board: Array<string | null>; difficulty: string };
      const index = Number(params.index);
      if (!Number.isInteger(index) || index < 0 || index > 8 || details.board[index] !== null) throw new ApiError(400, "Invalid move.");
      details.board[index] = "X";
      const finish = async (outcome: "win" | "lose" | "tie") => {
        const mult = outcome === "win" ? ({ easy: 2.5, medium: 4.5, hard: 6 }[details.difficulty] ?? 4.5) : 0;
        const payout = outcome === "win" ? payoutOf(Number(round.bet), mult) : 0;
        const balance = await creditPayout(tx, userId, payout, "tictactoe", round.id);
        await saveRound(tx, { ...round, status: outcome === "win" ? "won" : "lost", payout, multiplier: mult, details });
        return { status: "ended", outcome, balance, board: details.board, payout, multiplier: mult, line: tttWinner(details.board)?.line ?? null };
      };
      if (tttWinner(details.board)?.winner === "X") return finish("win");
      if (details.board.every((cell) => cell !== null)) return finish("tie");
      const ai = tttAi(details.board, details.difficulty);
      if (ai !== null) details.board[ai] = "O";
      if (tttWinner(details.board)?.winner === "O") return finish("lose");
      if (details.board.every((cell) => cell !== null)) return finish("tie");
      await saveRound(tx, { ...round, details });
      return { status: "playing", balance: await balanceOf(tx, userId), board: details.board, ai };
    }

    if (game === "lumen" && action === "start") {
      const bet = intBet(body.bet);
      const difficulty = typeof params.difficulty === "string" && params.difficulty in LUMEN_LEVELS
        ? params.difficulty as LumenLevel
        : "medium";
      if (await activeRound(tx, userId, "lumen")) throw new ApiError(409, "A Lumen Run is already open.");
      const spec = LUMEN_LEVELS[difficulty];
      const roundId = crypto.randomUUID();
      await debitBet(tx, userId, bet, "lumen", roundId, key);
      await insertRound(tx, roundId, userId, "lumen", bet, "active", 0, 1, {
        difficulty,
        steps: 0,
        lanes: spec.lanes,
      });
      return {
        status: "active",
        balance: await balanceOf(tx, userId),
        difficulty,
        steps: 0,
        lanes: spec.lanes,
        multiplier: 1,
        nextMultiplier: lumenMultiplier(1, spec.survive),
        bet,
      };
    }
    if (game === "lumen" && (action === "step" || action === "cashout")) {
      const round = await activeRound(tx, userId, "lumen");
      if (!round) throw new ApiError(409, "No Lumen Run is open.");
      const details = round.details as { difficulty: LumenLevel; steps: number; lanes: number };
      const spec = LUMEN_LEVELS[details.difficulty];
      if (action === "step") {
        const survived = randomUnit() < spec.survive;
        if (!survived) {
          const lost = { ...round, status: "lost", payout: 0, multiplier: 0, details: { ...details, hit: details.steps } };
          await saveRound(tx, lost);
          return {
            status: "lost",
            balance: await balanceOf(tx, userId),
            steps: details.steps,
            lanes: details.lanes,
            payout: 0,
            multiplier: 0,
            bet: Number(round.bet),
          };
        }
        details.steps += 1;
        const mult = lumenMultiplier(details.steps, spec.survive);
        if (details.steps >= details.lanes) {
          const payout = payoutOf(Number(round.bet), mult);
          const balance = await creditPayout(tx, userId, payout, "lumen", round.id);
          await saveRound(tx, { ...round, status: "won", payout, multiplier: mult, details });
          return { status: "won", balance, steps: details.steps, lanes: details.lanes, payout, multiplier: mult, bet: Number(round.bet) };
        }
        await saveRound(tx, { ...round, details, multiplier: mult });
        return {
          status: "active",
          balance: await balanceOf(tx, userId),
          steps: details.steps,
          lanes: details.lanes,
          multiplier: mult,
          nextMultiplier: lumenMultiplier(details.steps + 1, spec.survive),
          bet: Number(round.bet),
        };
      }
      if (details.steps < 1) throw new ApiError(400, "Cross a lane before cashing out.");
      const mult = lumenMultiplier(details.steps, spec.survive);
      const payout = payoutOf(Number(round.bet), mult);
      const balance = await creditPayout(tx, userId, payout, "lumen", round.id);
      await saveRound(tx, { ...round, status: "cashed_out", payout, multiplier: mult, details });
      return { status: "cashed_out", balance, steps: details.steps, lanes: details.lanes, payout, multiplier: mult, bet: Number(round.bet) };
    }

    throw new ApiError(400, "Unknown casino action.");
  });
}

function plinkoResult(bet: number, params: Record<string, unknown>) {
  const rows = Number(params.rows ?? 12);
  if (!Number.isInteger(rows) || rows < 8 || rows > 16) throw new ApiError(400, "Plinko rows must be from 8 to 16.");
  const risk = params.risk === "low" || params.risk === "high" || params.risk === "medium" ? params.risk as PlinkoRisk : "medium";
  const path: number[] = [];
  let slot = 0;
  for (let i = 0; i < rows; i += 1) {
    const bit = randomInt(0, 2);
    path.push(bit);
    slot += bit;
  }
  const table = plinkoTable(rows, risk);
  const multiplier = table[slot];
  return {
    payout: payoutOf(bet, multiplier),
    multiplier,
    details: { rows, risk, path, slot, table, won: multiplier >= 1 },
  };
}

function boxesResult(bet: number, params: Record<string, unknown>) {
  const count = [3, 4, 5].includes(Number(params.count)) ? Number(params.count) : 3;
  const pick = Number(params.pick);
  if (!Number.isInteger(pick) || pick < 0 || pick >= count) throw new ApiError(400, "Pick a box.");
  const prize = randomInt(0, count);
  const won = pick === prize;
  const multiplier = won ? boxesMultiplier(count) : 0;
  return {
    payout: won ? payoutOf(bet, multiplier) : 0,
    multiplier,
    details: { count, pick, prize, won },
  };
}

function coinsResult(bet: number, _params: Record<string, unknown>) {
  const faces = Array.from({ length: 5 }, () => randomInt(0, 2));
  const violet = faces.reduce((sum, face) => sum + face, 0);
  const multiplier = coinTable()[violet];
  return {
    payout: payoutOf(bet, multiplier),
    multiplier,
    details: { faces, violet, won: multiplier > 0 },
  };
}

export async function casinoHistory(userId: string) {
  return sql(
    `select id, game, status, bet, payout, multiplier, details, created_at
     from game_rounds where user_id = $1 and status <> 'active'
     order by created_at desc limit 50`,
    [userId],
  );
}
