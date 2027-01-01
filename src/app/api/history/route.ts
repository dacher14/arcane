import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { errorResponse, json } from "@/lib/http";

export async function GET() {
  try {
    const user = await requireUser();
    const rounds = await sql(
      `select id, game, status, bet, payout, multiplier, details, created_at, settled_at
       from game_rounds
       where user_id = $1
       order by created_at desc
       limit 50`,
      [user.id],
    );
    const safe = rounds.map((round) => {
      const row = round as {
        status: string;
        details: Record<string, unknown>;
        game: string;
      };
      if (row.status === "active" && row.game === "crash") {
        return { ...row, details: {} };
      }
      if (row.status === "active" && row.game === "mines") {
        const details = row.details ?? {};
        return {
          ...row,
          details: {
            mines: details.mines,
            revealed: details.revealed,
          },
        };
      }
      return row;
    });
    return json({ rounds: safe });
  } catch (error) {
    return errorResponse(error);
  }
}
