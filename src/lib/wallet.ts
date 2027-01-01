import { withTransaction, type Queryable } from "./db";
import { ApiError } from "./http";
import { STARTING_BALANCE } from "./games/math";

export type WalletSnapshot = {
  balance: number;
  replayed: boolean;
};

async function lockUser(tx: Queryable, userId: string): Promise<number> {
  const rows = await tx.query<{ balance: number }>(
    "select balance from users where id = $1 for update",
    [userId],
  );
  if (!rows[0]) throw new ApiError(401, "Sign in to continue.");
  return Number(rows[0].balance);
}

export async function readIdempotent(
  tx: Queryable,
  userId: string,
  key: string,
): Promise<unknown | null> {
  const rows = await tx.query<{ response: unknown }>(
    "select response from idempotency_records where user_id = $1 and key = $2",
    [userId, key],
  );
  return rows[0]?.response ?? null;
}

export async function writeIdempotent(
  tx: Queryable,
  userId: string,
  key: string,
  route: string,
  response: unknown,
): Promise<void> {
  await tx.query(
    `insert into idempotency_records (user_id, key, route, response)
     values ($1, $2, $3, $4::jsonb)`,
    [userId, key, route, JSON.stringify(response)],
  );
}

export async function debitBet(
  tx: Queryable,
  userId: string,
  bet: number,
  game: string,
  roundId: string,
  idempotencyKey: string,
): Promise<number> {
  const balance = await lockUser(tx, userId);
  if (balance < bet) throw new ApiError(400, "Insufficient DEMO CREDITS.");
  const next = balance - bet;
  await tx.query("update users set balance = $1 where id = $2", [next, userId]);
  await tx.query(
    `insert into wallet_transactions
      (id, user_id, kind, amount, balance_after, game, round_id, idempotency_key)
     values ($1, $2, 'bet', $3, $4, $5, $6, $7)`,
    [crypto.randomUUID(), userId, -bet, next, game, roundId, idempotencyKey],
  );
  return next;
}

export async function creditPayout(
  tx: Queryable,
  userId: string,
  payout: number,
  game: string,
  roundId: string,
): Promise<number> {
  const balance = await lockUser(tx, userId);
  if (payout <= 0) return balance;
  const next = balance + payout;
  await tx.query("update users set balance = $1 where id = $2", [next, userId]);
  await tx.query(
    `insert into wallet_transactions
      (id, user_id, kind, amount, balance_after, game, round_id)
     values ($1, $2, 'payout', $3, $4, $5, $6)`,
    [crypto.randomUUID(), userId, payout, next, game, roundId],
  );
  return next;
}

export async function resetBalance(userId: string, idempotencyKey: string): Promise<{
  balance: number;
  replayed: boolean;
}> {
  return withTransaction(async (tx) => {
    const replay = await readIdempotent(tx, userId, idempotencyKey);
    if (replay) return { ...(replay as { balance: number }), replayed: true };

    const balance = await lockUser(tx, userId);
    const delta = STARTING_BALANCE - balance;
    await tx.query("update users set balance = $1 where id = $2", [
      STARTING_BALANCE,
      userId,
    ]);
    await tx.query(
      `insert into wallet_transactions
        (id, user_id, kind, amount, balance_after, idempotency_key)
       values ($1, $2, 'demo_reset', $3, $4, $5)`,
      [crypto.randomUUID(), userId, delta, STARTING_BALANCE, idempotencyKey],
    );
    const response = { balance: STARTING_BALANCE, replayed: false };
    await writeIdempotent(tx, userId, idempotencyKey, "wallet.reset", response);
    return response;
  });
}

export async function withIdempotency<T extends Record<string, unknown>>(
  userId: string,
  key: string,
  route: string,
  work: (tx: Queryable) => Promise<T>,
): Promise<T & { replayed: boolean }> {
  return withTransaction(async (tx) => {
    await lockUser(tx, userId);
    const replay = await readIdempotent(tx, userId, key);
    if (replay) return { ...(replay as T), replayed: true };
    const result = await work(tx);
    const stored = { ...result, replayed: false };
    await writeIdempotent(tx, userId, key, route, stored);
    return stored;
  });
}
