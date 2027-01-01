import { requireUser } from "@/lib/auth";
import { cashoutCrash, crashHistory, crashState, startCrash } from "@/lib/games/crash";
import { errorResponse, json, readIdempotencyKey, readJson } from "@/lib/http";

export async function GET() {
  try {
    const user = await requireUser();
    const [state, history] = await Promise.all([crashState(user.id), crashHistory(user.id)]);
    return json({ state, history });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const body = await readJson(request);
    const action = body.action;
    const key = readIdempotencyKey(body, request);
    if (action === "start") {
      const state = await startCrash({
        userId: user.id,
        bet: body.bet,
        idempotencyKey: key,
      });
      return json({ state });
    }
    if (action === "cashout") {
      const state = await cashoutCrash({ userId: user.id, idempotencyKey: key });
      return json({ state });
    }
    return json({ error: "Unknown Crash action." }, 400);
  } catch (error) {
    return errorResponse(error);
  }
}
