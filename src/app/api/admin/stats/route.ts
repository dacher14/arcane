import { requireAdmin } from "@/lib/auth";
import { sql } from "@/lib/db";
import { errorResponse, json } from "@/lib/http";

export async function GET() {
  try {
    await requireAdmin();
    const [users] = await sql<{ count: string }>("select count(*)::text as count from users");
    const [rounds] = await sql<{ count: string }>("select count(*)::text as count from game_rounds");
    const [wagered] = await sql<{ total: string }>(
      "select coalesce(sum(bet), 0)::text as total from game_rounds",
    );
    const [won] = await sql<{ total: string }>(
      "select coalesce(sum(payout), 0)::text as total from game_rounds",
    );
    const activity = await sql(
      `select r.id, r.game, r.status, r.bet, r.payout, r.multiplier, r.created_at,
              u.display_name, u.email, u.is_guest
       from game_rounds r
       join users u on u.id = r.user_id
       order by r.created_at desc
       limit 30`,
    );
    return json({
      users: Number(users.count),
      rounds: Number(rounds.count),
      wagered: Number(wagered.total),
      won: Number(won.total),
      activity,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
