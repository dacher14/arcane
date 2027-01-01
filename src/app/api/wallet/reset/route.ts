import { requireUser } from "@/lib/auth";
import { errorResponse, json, readIdempotencyKey, readJson } from "@/lib/http";
import { resetBalance } from "@/lib/wallet";

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const body = await readJson(request);
    const key = readIdempotencyKey(body, request);
    const result = await resetBalance(user.id, key);
    return json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
