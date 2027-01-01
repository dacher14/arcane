import { sql, withTransaction, type Queryable } from "../db";
import { ApiError } from "../http";
import { randomUnit } from "../rng";
import { creditPayout, debitBet, withIdempotency } from "../wallet";
import {
  crashElapsedFor,
  crashMultiplierAt,
  crashPointFromUnit,
  isValidBet,
  payoutFor,
} from "./math";

type CrashDetails = {
  crashPoint: number;
  startedAt: number;
  crashAt: number;
};

type RoundRow = {
  id: string;
  status: string;
  bet: number;
  payout: number;
  multiplier: string | number | null;
  details: CrashDetails;
  created_at: Date | string;
};

export type CrashPublic = {
  roundId: string | null;
  status: "idle" | "running" | "crashed" | "cashed_out";
  bet: number;
  startedAt: number | null;
  serverNow: number;
  multiplier: number;
  crashPoint: number | null;
  payout: number;
  balance: number;
  replayed?: boolean;
};

function crashAtFrom(details: CrashDetails): number {
  return details.crashAt;
}

async function settleIfCrashed(
  tx: Queryable,
  userId: string,
  round: RoundRow,
  now: number,
): Promise<RoundRow> {
  if (round.status !== "active") return round;
  if (now < crashAtFrom(round.details)) return round;
  await tx.query(
    `update game_rounds
     set status = 'lost', payout = 0, multiplier = $2, settled_at = now()
     where id = $1 and status = 'active'`,
    [round.id, round.details.crashPoint],
  );
  return { ...round, status: "lost", payout: 0, multiplier: round.details.crashPoint };
}

function toPublic(round: RoundRow | null, balance: number, now: number): CrashPublic {
  if (!round) {
    return {
      roundId: null,
      status: "idle",
      bet: 0,
      startedAt: null,
      serverNow: now,
      multiplier: 1,
      crashPoint: null,
      payout: 0,
      balance,
    };
  }
  const elapsed = now - round.details.startedAt;
  const live = crashMultiplierAt(elapsed);
  if (round.status === "active") {
    return {
      roundId: round.id,
      status: "running",
      bet: Number(round.bet),
      startedAt: round.details.startedAt,
      serverNow: now,
      multiplier: Math.min(live, round.details.crashPoint),
      crashPoint: null,
      payout: 0,
      balance,
    };
  }
  return {
    roundId: round.id,
    status: round.status === "cashed_out" ? "cashed_out" : "crashed",
    bet: Number(round.bet),
    startedAt: round.details.startedAt,
    serverNow: now,
    multiplier: Number(round.multiplier ?? round.details.crashPoint),
    crashPoint: round.details.crashPoint,
    payout: Number(round.payout),
    balance,
  };
}

export async function crashState(userId: string): Promise<CrashPublic> {
  const now = Date.now();
  return withTransaction(async (tx) => {
    const rows = await tx.query<RoundRow>(
      `select id, status, bet, payout, multiplier, details, created_at
       from game_rounds
       where user_id = $1 and game = 'crash'
       order by created_at desc
       limit 1
       for update`,
      [userId],
    );
    const balanceRows = await tx.query<{ balance: number }>(
      "select balance from users where id = $1",
      [userId],
    );
    const balance = Number(balanceRows[0]?.balance ?? 0);
    if (!rows[0]) return toPublic(null, balance, now);
    const settled = await settleIfCrashed(tx, userId, rows[0], now);
    return toPublic(settled, balance, now);
  });
}

export async function startCrash(input: {
  userId: string;
  bet: unknown;
  idempotencyKey: string;
}): Promise<CrashPublic> {
  if (!isValidBet(input.bet)) throw new ApiError(400, "Bet must be a whole number of DEMO CREDITS.");
  const bet = input.bet;

  return withIdempotency(input.userId, input.idempotencyKey, "crash.start", async (tx) => {
    const now = Date.now();
    const active = await tx.query<RoundRow>(
      `select id, status, bet, payout, multiplier, details, created_at
       from game_rounds
       where user_id = $1 and game = 'crash' and status = 'active'
       for update`,
      [input.userId],
    );
    if (active[0]) {
      const settled = await settleIfCrashed(tx, input.userId, active[0], now);
      if (settled.status === "active") {
        throw new ApiError(409, "A Crash round is already running.");
      }
    }

    const crashPoint = crashPointFromUnit(randomUnit());
    const startedAt = now;
    const crashAt = startedAt + crashElapsedFor(crashPoint);
    const roundId = crypto.randomUUID();
    const balance = await debitBet(
      tx,
      input.userId,
      bet,
      "crash",
      roundId,
      input.idempotencyKey,
    );
    const details: CrashDetails = { crashPoint, startedAt, crashAt };
    await tx.query(
      `insert into game_rounds (id, user_id, game, status, bet, payout, multiplier, details)
       values ($1, $2, 'crash', 'active', $3, 0, 1, $4::jsonb)`,
      [roundId, input.userId, bet, JSON.stringify(details)],
    );

    if (crashPoint <= 1) {
      await tx.query(
        `update game_rounds
         set status = 'lost', payout = 0, multiplier = 1, settled_at = now()
         where id = $1`,
        [roundId],
      );
      return toPublic(
        {
          id: roundId,
          status: "lost",
          bet,
          payout: 0,
          multiplier: 1,
          details,
          created_at: new Date(now).toISOString(),
        },
        balance,
        now,
      );
    }

    return toPublic(
      {
        id: roundId,
        status: "active",
        bet,
        payout: 0,
        multiplier: 1,
        details,
        created_at: new Date(now).toISOString(),
      },
      balance,
      now,
    );
  });
}

export async function cashoutCrash(input: {
  userId: string;
  idempotencyKey: string;
}): Promise<CrashPublic> {
  return withIdempotency(input.userId, input.idempotencyKey, "crash.cashout", async (tx) => {
    const now = Date.now();
    const rows = await tx.query<RoundRow>(
      `select id, status, bet, payout, multiplier, details, created_at
       from game_rounds
       where user_id = $1 and game = 'crash' and status = 'active'
       for update`,
      [input.userId],
    );
    const round = rows[0];
    if (!round) throw new ApiError(409, "No Crash round is running.");
    const settled = await settleIfCrashed(tx, input.userId, round, now);
    if (settled.status !== "active") {
      const balanceRows = await tx.query<{ balance: number }>(
        "select balance from users where id = $1",
        [input.userId],
      );
      return toPublic(settled, Number(balanceRows[0].balance), now);
    }

    const multiplier = crashMultiplierAt(now - round.details.startedAt);
    if (multiplier >= round.details.crashPoint) {
      await tx.query(
        `update game_rounds
         set status = 'lost', payout = 0, multiplier = $2, settled_at = now()
         where id = $1`,
        [round.id, round.details.crashPoint],
      );
      const balanceRows = await tx.query<{ balance: number }>(
        "select balance from users where id = $1",
        [input.userId],
      );
      return toPublic(
        { ...round, status: "lost", payout: 0, multiplier: round.details.crashPoint },
        Number(balanceRows[0].balance),
        now,
      );
    }

    const cashMultiplier = Math.max(1, multiplier);
    const payout = payoutFor(Number(round.bet), cashMultiplier);
    const balance = await creditPayout(tx, input.userId, payout, "crash", round.id);
    await tx.query(
      `update game_rounds
       set status = 'cashed_out', payout = $2, multiplier = $3, settled_at = now()
       where id = $1`,
      [round.id, payout, cashMultiplier],
    );
    return toPublic(
      { ...round, status: "cashed_out", payout, multiplier: cashMultiplier },
      balance,
      now,
    );
  });
}

export async function crashHistory(userId: string) {
  return sql<{
    id: string;
    bet: number;
    payout: number;
    status: string;
    multiplier: string | number | null;
    details: CrashDetails;
    created_at: string;
  }>(
    `select id, bet, payout, status, multiplier, details, created_at
     from game_rounds
     where user_id = $1 and game = 'crash' and status <> 'active'
     order by created_at desc
     limit 20`,
    [userId],
  );
}
