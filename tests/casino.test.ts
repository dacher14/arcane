import { beforeEach, describe, expect, it } from "vitest";
import { casinoPlay } from "../src/lib/casino/engine";
import { sql } from "../src/lib/db";
import { STARTING_BALANCE } from "../src/lib/games/math";

async function createPlayer(balance = STARTING_BALANCE) {
  const id = crypto.randomUUID();
  await sql(
    `insert into users (id, email, password_hash, display_name, role, is_guest, balance)
     values ($1, $2, 'x', 'Tester', 'player', false, $3)`,
    [id, `${id}@example.com`, balance],
  );
  return id;
}

describe("casino settlement", () => {
  beforeEach(async () => {
    await sql("delete from idempotency_records");
    await sql("delete from wallet_transactions");
    await sql("delete from game_rounds");
    await sql("delete from casino_claims");
    await sql("delete from sessions");
    await sql("delete from users");
  });

  it("settles dice on the server and never overdraws the wallet", async () => {
    const userId = await createPlayer(40);
    await expect(
      casinoPlay(userId, { game: "dice", action: "play", bet: 50, params: { mode: "under", target: 50 }, idempotencyKey: "dice-overdraw" }),
    ).rejects.toThrow(/Insufficient/);

    const result = await casinoPlay(userId, {
      game: "dice",
      action: "play",
      bet: 10,
      params: { mode: "under", target: 50 },
      idempotencyKey: "dice-ok-1",
    }) as unknown as { roll: number; balance: number; payout: number };
    expect(result.roll).toBeGreaterThanOrEqual(1);
    expect(result.roll).toBeLessThanOrEqual(100);
    expect(result.balance).toBeGreaterThanOrEqual(0);
    const [row] = await sql<{ balance: number }>("select balance from users where id = $1", [userId]);
    expect(Number(row.balance)).toBe(result.balance);
  });

  it("keeps mines outcomes on the server until a tile is revealed", async () => {
    const userId = await createPlayer();
    const started = await casinoPlay(userId, {
      game: "mines",
      action: "start",
      bet: 25,
      params: { gridSize: 5, mines: 3 },
      idempotencyKey: "mines-start-1",
    }) as unknown as { status: string; minePositions: number[] | null; balance: number };
    expect(started.status).toBe("active");
    expect(started.minePositions).toBeNull();
    expect(started.balance).toBe(STARTING_BALANCE - 25);
  });

  it("lets three card poker play after the deal", async () => {
    const userId = await createPlayer();
    const dealt = await casinoPlay(userId, {
      game: "threecardpoker",
      action: "deal",
      bet: 10,
      params: { pairPlusBet: 0 },
      idempotencyKey: "tcp-deal-1",
    }) as unknown as { status: string };
    expect(dealt.status).toBe("decision");
    const played = await casinoPlay(userId, {
      game: "threecardpoker",
      action: "play",
      idempotencyKey: "tcp-play-1",
    }) as unknown as { status: string; payout: number; balance: number };
    expect(played.status).toBe("ended");
    expect(played.balance).toBeGreaterThanOrEqual(0);
  });

  it("hides the crash point while a round is running", async () => {
    const userId = await createPlayer();
    const started = await casinoPlay(userId, {
      game: "crash",
      action: "start",
      bet: 20,
      params: { fastMode: true },
      idempotencyKey: "crash-start-1",
    }) as unknown as { status: string; crashPoint: number | null };
    if (started.status === "running") expect(started.crashPoint).toBeNull();
    else expect(started.status).toBe("crashed");
  });
});
