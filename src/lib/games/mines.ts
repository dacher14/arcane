import { sql } from "../db";
import { ApiError } from "../http";
import { pickMinePositions } from "../rng";
import { creditPayout, debitBet, withIdempotency } from "../wallet";
import {
  isValidBet,
  isValidMines,
  MINES_CELLS,
  minesMultiplier,
  payoutFor,
} from "./math";

type MinesDetails = {
  mines: number;
  minePositions: number[];
  revealed: number[];
};

type RoundRow = {
  id: string;
  user_id: string;
  status: string;
  bet: number;
  payout: number;
  multiplier: string | number | null;
  details: MinesDetails;
};

export type MinesPublic = {
  roundId: string;
  status: string;
  bet: number;
  mines: number;
  revealed: number[];
  hitMine: number | null;
  minePositions: number[] | null;
  multiplier: number;
  nextMultiplier: number | null;
  potentialWin: number;
  payout: number;
  balance: number;
  replayed?: boolean;
};

function publicState(round: RoundRow, balance: number, hitMine: number | null = null): MinesPublic {
  const revealedSafe = round.details.revealed.length;
  const active = round.status === "active";
  const multiplier = minesMultiplier(round.details.mines, revealedSafe);
  const remainingSafe = MINES_CELLS - round.details.mines - revealedSafe;
  const nextMultiplier =
    active && remainingSafe > 0
      ? minesMultiplier(round.details.mines, revealedSafe + 1)
      : null;
  return {
    roundId: round.id,
    status: round.status,
    bet: Number(round.bet),
    mines: round.details.mines,
    revealed: round.details.revealed,
    hitMine,
    minePositions: active ? null : round.details.minePositions,
    multiplier,
    nextMultiplier,
    potentialWin: payoutFor(Number(round.bet), multiplier),
    payout: Number(round.payout),
    balance,
  };
}

async function loadActive(userId: string): Promise<RoundRow | null> {
  const rows = await sql<RoundRow>(
    `select id, user_id, status, bet, payout, multiplier, details
     from game_rounds
     where user_id = $1 and game = 'mines' and status = 'active'
     order by created_at desc
     limit 1`,
    [userId],
  );
  return rows[0] ?? null;
}

export async function minesState(userId: string, balance: number): Promise<MinesPublic | null> {
  const round = await loadActive(userId);
  return round ? publicState(round, balance) : null;
}

export async function startMines(input: {
  userId: string;
  bet: unknown;
  mines: unknown;
  idempotencyKey: string;
}): Promise<MinesPublic> {
  if (!isValidBet(input.bet)) throw new ApiError(400, "Bet must be a whole number of DEMO CREDITS.");
  if (!isValidMines(input.mines)) throw new ApiError(400, "Choose between 1 and 24 mines.");
  const bet = input.bet;
  const mines = input.mines;

  return withIdempotency(input.userId, input.idempotencyKey, "mines.start", async (tx) => {
    const active = await tx.query<{ id: string }>(
      "select id from game_rounds where user_id = $1 and game = 'mines' and status = 'active' for update",
      [input.userId],
    );
    if (active[0]) throw new ApiError(409, "Finish the current Mines round first.");

    const roundId = crypto.randomUUID();
    const balance = await debitBet(
      tx,
      input.userId,
      bet,
      "mines",
      roundId,
      input.idempotencyKey,
    );
    const details: MinesDetails = {
      mines,
      minePositions: pickMinePositions(mines),
      revealed: [],
    };
    await tx.query(
      `insert into game_rounds (id, user_id, game, status, bet, payout, multiplier, details)
       values ($1, $2, 'mines', 'active', $3, 0, 1, $4::jsonb)`,
      [roundId, input.userId, bet, JSON.stringify(details)],
    );
    return publicState(
      {
        id: roundId,
        user_id: input.userId,
        status: "active",
        bet,
        payout: 0,
        multiplier: 1,
        details,
      },
      balance,
    );
  });
}

export async function revealMines(input: {
  userId: string;
  cell: unknown;
}): Promise<MinesPublic> {
  if (typeof input.cell !== "number" || !Number.isInteger(input.cell) || input.cell < 0 || input.cell > 24) {
    throw new ApiError(400, "Choose a cell on the 5×5 board.");
  }
  const cell = input.cell;

  const { withTransaction } = await import("../db");
  return withTransaction(async (tx) => {
    const rows = await tx.query<RoundRow>(
      `select id, user_id, status, bet, payout, multiplier, details
       from game_rounds
       where user_id = $1 and game = 'mines' and status = 'active'
       for update`,
      [input.userId],
    );
    const round = rows[0];
    if (!round) throw new ApiError(409, "No active Mines round.");
    if (round.details.revealed.includes(cell)) {
      throw new ApiError(400, "That cell is already open.");
    }

    const hit = round.details.minePositions.includes(cell);
    if (hit) {
      await tx.query(
        `update game_rounds
         set status = 'lost', payout = 0, multiplier = 0, settled_at = now(),
             details = $2::jsonb
         where id = $1`,
        [
          round.id,
          JSON.stringify({ ...round.details, revealed: [...round.details.revealed, cell] }),
        ],
      );
      const balanceRows = await tx.query<{ balance: number }>(
        "select balance from users where id = $1",
        [input.userId],
      );
      return publicState(
        {
          ...round,
          status: "lost",
          payout: 0,
          details: { ...round.details, revealed: [...round.details.revealed, cell] },
        },
        Number(balanceRows[0].balance),
        cell,
      );
    }

    const revealed = [...round.details.revealed, cell];
    const cleared = revealed.length === MINES_CELLS - round.details.mines;
    const multiplier = minesMultiplier(round.details.mines, revealed.length);
    if (cleared) {
      const payout = payoutFor(Number(round.bet), multiplier);
      const balance = await creditPayout(tx, input.userId, payout, "mines", round.id);
      await tx.query(
        `update game_rounds
         set status = 'won', payout = $2, multiplier = $3, settled_at = now(), details = $4::jsonb
         where id = $1`,
        [round.id, payout, multiplier, JSON.stringify({ ...round.details, revealed })],
      );
      return publicState(
        {
          ...round,
          status: "won",
          payout,
          multiplier,
          details: { ...round.details, revealed },
        },
        balance,
      );
    }

    await tx.query(
      `update game_rounds set multiplier = $2, details = $3::jsonb where id = $1`,
      [round.id, multiplier, JSON.stringify({ ...round.details, revealed })],
    );
    const balanceRows = await tx.query<{ balance: number }>(
      "select balance from users where id = $1",
      [input.userId],
    );
    return publicState(
      { ...round, multiplier, details: { ...round.details, revealed } },
      Number(balanceRows[0].balance),
    );
  });
}

export async function cashoutMines(input: {
  userId: string;
  idempotencyKey: string;
}): Promise<MinesPublic> {
  return withIdempotency(input.userId, input.idempotencyKey, "mines.cashout", async (tx) => {
    const rows = await tx.query<RoundRow>(
      `select id, user_id, status, bet, payout, multiplier, details
       from game_rounds
       where user_id = $1 and game = 'mines' and status = 'active'
       for update`,
      [input.userId],
    );
    const round = rows[0];
    if (!round) throw new ApiError(409, "No active Mines round.");
    if (round.details.revealed.length < 1) {
      throw new ApiError(400, "Open at least one safe cell before cashing out.");
    }
    const multiplier = minesMultiplier(round.details.mines, round.details.revealed.length);
    const payout = payoutFor(Number(round.bet), multiplier);
    const balance = await creditPayout(tx, input.userId, payout, "mines", round.id);
    await tx.query(
      `update game_rounds
       set status = 'cashed_out', payout = $2, multiplier = $3, settled_at = now()
       where id = $1`,
      [round.id, payout, multiplier],
    );
    return publicState(
      { ...round, status: "cashed_out", payout, multiplier },
      balance,
    );
  });
}
