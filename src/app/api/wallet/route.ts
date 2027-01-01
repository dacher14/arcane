import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { errorResponse, json } from "@/lib/http";

export async function GET() {
  try {
    const user = await requireUser();
    const transactions = await sql(
      `select id, kind, amount, balance_after, game, round_id, created_at
       from wallet_transactions
       where user_id = $1
       order by created_at desc
       limit 50`,
      [user.id],
    );
    return json({ balance: user.balance, transactions });
  } catch (error) {
    return errorResponse(error);
  }
}
