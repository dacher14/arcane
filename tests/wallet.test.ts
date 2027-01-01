import { beforeEach, describe, expect, it } from "vitest";
import { sql } from "../src/lib/db";
import { playDice } from "../src/lib/games/dice";
import { STARTING_BALANCE } from "../src/lib/games/math";
import { resetBalance } from "../src/lib/wallet";

async function createPlayer(balance = STARTING_BALANCE) {
  const id = crypto.randomUUID();
  await sql(
    `insert into users (id, email, password_hash, display_name, role, is_guest, balance)
     values ($1, $2, 'x', 'Tester', 'player', false, $3)`,
    [id, `${id}@example.com`, balance],
  );
  return id;
}

describe("wallet and idempotency", () => {
  beforeEach(async () => {
    await sql("delete from idempotency_records");
    await sql("delete from wallet_transactions");
    await sql("delete from game_rounds");
    await sql("delete from casino_claims");
    await sql("delete from sessions");
    await sql("delete from users");
  });

  it("never lets a balance go negative", async () => {
    const userId = await createPlayer(50);
    await expect(
      playDice({
        userId,
        bet: 100,
        target: 50,
        direction: "below",
        idempotencyKey: "wallet-negative-1",
      }),
    ).rejects.toThrow(/Insufficient/);
    const [row] = await sql<{ balance: number }>("select balance from users where id = $1", [userId]);
    expect(Number(row.balance)).toBe(50);
  });

  it("does not double-charge a repeated dice request", async () => {
    const userId = await createPlayer(1000);
    const first = await playDice({
      userId,
      bet: 100,
      target: 50,
      direction: "below",
      idempotencyKey: "same-dice-key",
    });
    const second = await playDice({
      userId,
      bet: 100,
      target: 50,
      direction: "below",
      idempotencyKey: "same-dice-key",
    });
    expect(second.replayed).toBe(true);
    expect(second.roundId).toBe(first.roundId);
    expect(second.roll).toBe(first.roll);
    const rounds = await sql("select id from game_rounds where user_id = $1", [userId]);
    expect(rounds).toHaveLength(1);
    const [row] = await sql<{ balance: number }>("select balance from users where id = $1", [userId]);
    expect(Number(row.balance)).toBe(first.balance);
  });

  it("resets the demo wallet once per idempotency key", async () => {
    const userId = await createPlayer(250);
    const first = await resetBalance(userId, "reset-key-1");
    const second = await resetBalance(userId, "reset-key-1");
    expect(first.balance).toBe(STARTING_BALANCE);
    expect(second.replayed).toBe(true);
    const txs = await sql("select id from wallet_transactions where user_id = $1 and kind = 'demo_reset'", [
      userId,
    ]);
    expect(txs).toHaveLength(1);
  });
});
