import { requireUser } from "@/lib/auth";
import { casinoHistory, casinoPlay, casinoState } from "@/lib/casino/engine";
import { errorResponse, json, readJson } from "@/lib/http";

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const game = new URL(request.url).searchParams.get("game");
    if (game) return json(await casinoState(user.id, game));
    const [history, claims] = await Promise.all([casinoHistory(user.id), readClaims(user.id, user.balance)]);
    return json({ balance: user.balance, history, claims });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const body = await readJson(request);
    return json(await casinoPlay(user.id, body));
  } catch (error) {
    return errorResponse(error);
  }
}

async function readClaims(userId: string, balance: number) {
  const { sql } = await import("@/lib/db");
  const { unlockedAchievements } = await import("@/lib/casino/achievements");
  await sql(
    `insert into casino_claims (user_id) values ($1)
     on conflict (user_id) do update set user_id = excluded.user_id`,
    [userId],
  );
  const rounds = await sql<{ bet: number; payout: number; multiplier: number }>(
    `select bet, payout, coalesce(multiplier, 0) as multiplier
     from game_rounds where user_id = $1 and status <> 'active'
     order by created_at desc limit 500`,
    [userId],
  );
  const unlocked = unlockedAchievements(rounds, balance);
  const rows = await sql<{
    free_credits_used: number;
    daily_last_claimed: string | null;
    daily_streak: number;
    achievements_unlocked: string[];
    achievements_claimed: string[];
  }>(
    `update casino_claims set achievements_unlocked = $2::jsonb where user_id = $1
     returning free_credits_used, daily_last_claimed, daily_streak, achievements_unlocked, achievements_claimed`,
    [userId, JSON.stringify(unlocked)],
  );
  return rows[0];
}
