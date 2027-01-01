import { requireUser } from "@/lib/auth";
import { diceHistory, playDice } from "@/lib/games/dice";
import { errorResponse, json, readIdempotencyKey, readJson } from "@/lib/http";

export async function GET() {
  try {
    const user = await requireUser();
    const history = await diceHistory(user.id);
    return json({ history, balance: user.balance });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const body = await readJson(request);
    const result = await playDice({
      userId: user.id,
      bet: body.bet,
      target: body.target,
      direction: body.direction,
      idempotencyKey: readIdempotencyKey(body, request),
    });
    return json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
