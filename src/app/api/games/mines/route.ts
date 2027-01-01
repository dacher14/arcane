import { requireUser } from "@/lib/auth";
import { cashoutMines, minesState, revealMines, startMines } from "@/lib/games/mines";
import { errorResponse, json, readIdempotencyKey, readJson } from "@/lib/http";

export async function GET() {
  try {
    const user = await requireUser();
    const state = await minesState(user.id, user.balance);
    return json({ state, balance: user.balance });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const body = await readJson(request);
    if (body.action === "start") {
      const state = await startMines({
        userId: user.id,
        bet: body.bet,
        mines: body.mines,
        idempotencyKey: readIdempotencyKey(body, request),
      });
      return json({ state });
    }
    if (body.action === "reveal") {
      const state = await revealMines({ userId: user.id, cell: body.cell });
      return json({ state });
    }
    if (body.action === "cashout") {
      const state = await cashoutMines({
        userId: user.id,
        idempotencyKey: readIdempotencyKey(body, request),
      });
      return json({ state });
    }
    return json({ error: "Unknown Mines action." }, 400);
  } catch (error) {
    return errorResponse(error);
  }
}
