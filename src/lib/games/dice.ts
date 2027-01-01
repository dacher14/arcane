import { sql } from "../db";
import { ApiError } from "../http";
import { randomDiceRoll } from "../rng";
import { creditPayout, debitBet, withIdempotency } from "../wallet";
import {
  diceMultiplier,
  diceWinChance,
  diceWins,
  isValidBet,
  isValidDiceTarget,
  payoutFor,
} from "./math";

export type DiceResult = {
  roundId: string;
  roll: number;
  target: number;
  direction: "above" | "below";
  winChance: number;
  multiplier: number;
  bet: number;
  payout: number;
  won: boolean;
  balance: number;
  replayed: boolean;
};

export async function playDice(input: {
  userId: string;
  bet: unknown;
  target: unknown;
  direction: unknown;
  idempotencyKey: string;
}): Promise<DiceResult> {
  if (!isValidBet(input.bet)) throw new ApiError(400, "Bet must be a whole number of DEMO CREDITS.");
  if (!isValidDiceTarget(input.target)) {
    throw new ApiError(400, "Target must be between 2.00 and 98.00.");
  }
  if (input.direction !== "above" && input.direction !== "below") {
    throw new ApiError(400, "Choose Above or Below.");
  }
  const bet = input.bet;
  const target = input.target;
  const direction = input.direction;
  const multiplier = diceMultiplier(target, direction);
  const winChance = diceWinChance(target, direction);

  return withIdempotency(input.userId, input.idempotencyKey, "dice.play", async (tx) => {
    const roundId = crypto.randomUUID();
    await debitBet(tx, input.userId, bet, "dice", roundId, input.idempotencyKey);
    const roll = randomDiceRoll();
    const won = diceWins(roll, target, direction);
    const payout = won ? payoutFor(bet, multiplier) : 0;
    const balance = await creditPayout(tx, input.userId, payout, "dice", roundId);
    await tx.query(
      `insert into game_rounds
        (id, user_id, game, status, bet, payout, multiplier, details, settled_at)
       values ($1, $2, 'dice', $3, $4, $5, $6, $7::jsonb, now())`,
      [
        roundId,
        input.userId,
        won ? "won" : "lost",
        bet,
        payout,
        won ? multiplier : 0,
        JSON.stringify({ roll, target, direction, winChance, multiplier }),
      ],
    );
    return {
      roundId,
      roll,
      target,
      direction,
      winChance,
      multiplier,
      bet,
      payout,
      won,
      balance,
    };
  });
}

export async function diceHistory(userId: string) {
  return sql<{
    id: string;
    bet: number;
    payout: number;
    status: string;
    details: { roll: number; target: number; direction: string; multiplier: number };
    created_at: string;
  }>(
    `select id, bet, payout, status, details, created_at
     from game_rounds
     where user_id = $1 and game = 'dice'
     order by created_at desc
     limit 20`,
    [userId],
  );
}
