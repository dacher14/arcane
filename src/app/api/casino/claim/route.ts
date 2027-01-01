import { requireUser } from "@/lib/auth";
import { unlockedAchievements } from "@/lib/casino/achievements";
import { withTransaction } from "@/lib/db";
import { ApiError, errorResponse, json, readJson } from "@/lib/http";

const ACHIEVEMENTS: Record<string, number> = {
  first_win: 100,
  high_roller: 500,
  millionaire: 10000,
  streak_master: 2000,
  survivor: 1000,
  big_win: 2500,
  jackpot_hunter: 5000,
  bad_luck_brian: 500,
  loyal_player: 2000,
};

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const body = await readJson(request);
    const kind = String(body.kind ?? "");
    return json(await withTransaction(async (tx) => {
      await tx.query(
        `insert into casino_claims (user_id) values ($1) on conflict (user_id) do nothing`,
        [user.id],
      );
      const claims = (await tx.query<{
        free_credits_used: number;
        daily_last_claimed: string | null;
        daily_streak: number;
        achievements_claimed: string[];
      }>(`select free_credits_used, daily_last_claimed, daily_streak, achievements_claimed from casino_claims where user_id = $1 for update`, [user.id]))[0];
      const balanceRows = await tx.query<{ balance: number }>("select balance from users where id = $1 for update", [user.id]);
      let balance = Number(balanceRows[0].balance);

      if (kind === "free") {
        if (balance > 10) throw new ApiError(400, "Free credits are only available at 10 DEMO CREDITS or less.");
        if (claims.free_credits_used >= 3) throw new ApiError(400, "Free credits have already been used.");
        balance += 1000;
        await tx.query("update users set balance = $1 where id = $2", [balance, user.id]);
        await tx.query("update casino_claims set free_credits_used = free_credits_used + 1 where user_id = $1", [user.id]);
        await tx.query(
          `insert into wallet_transactions (id, user_id, kind, amount, balance_after) values ($1, $2, 'free_credits', 1000, $3)`,
          [crypto.randomUUID(), user.id, balance],
        );
        return { balance, freeCreditsUsed: claims.free_credits_used + 1 };
      }

      if (kind === "daily") {
        const last = claims.daily_last_claimed ? new Date(claims.daily_last_claimed).getTime() : 0;
        if (Date.now() - last < 86_400_000) throw new ApiError(400, "Daily bonus is not ready yet.");
        const streak = last && Date.now() - last < 172_800_000 ? claims.daily_streak + 1 : 1;
        const reward = Math.min(1000 + (streak - 1) * 100, 5000);
        balance += reward;
        await tx.query("update users set balance = $1 where id = $2", [balance, user.id]);
        await tx.query(
          `update casino_claims set daily_last_claimed = now(), daily_streak = $2 where user_id = $1`,
          [user.id, streak],
        );
        await tx.query(
          `insert into wallet_transactions (id, user_id, kind, amount, balance_after) values ($1, $2, 'daily_bonus', $3, $4)`,
          [crypto.randomUUID(), user.id, reward, balance],
        );
        return { balance, reward, streak, lastClaimed: Date.now() };
      }

      if (kind === "achievement") {
        const id = String(body.id ?? "");
        const reward = ACHIEVEMENTS[id];
        if (!reward) throw new ApiError(400, "Unknown achievement.");
        if (claims.achievements_claimed.includes(id)) throw new ApiError(400, "Achievement already claimed.");
        const rounds = await tx.query<{ bet: number; payout: number; multiplier: number }>(
          `select bet, payout, coalesce(multiplier, 0) as multiplier
           from game_rounds where user_id = $1 and status <> 'active'
           order by created_at desc limit 500`,
          [user.id],
        );
        if (!unlockedAchievements(rounds, balance).includes(id)) {
          throw new ApiError(400, "That achievement is not unlocked yet.");
        }
        balance += reward;
        const claimed = [...claims.achievements_claimed, id];
        await tx.query("update users set balance = $1 where id = $2", [balance, user.id]);
        await tx.query("update casino_claims set achievements_claimed = $2::jsonb where user_id = $1", [user.id, JSON.stringify(claimed)]);
        await tx.query(
          `insert into wallet_transactions (id, user_id, kind, amount, balance_after) values ($1, $2, 'achievement', $3, $4)`,
          [crypto.randomUUID(), user.id, reward, balance],
        );
        return { balance, claimed };
      }

      throw new ApiError(400, "Unknown claim.");
    }));
  } catch (error) {
    return errorResponse(error);
  }
}
