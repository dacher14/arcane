import { logoutUser } from "@/lib/auth";
import { errorResponse, json } from "@/lib/http";

export async function POST() {
  try {
    await logoutUser();
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
