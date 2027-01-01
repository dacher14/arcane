import { createGuest } from "@/lib/auth";
import { errorResponse, json } from "@/lib/http";

export async function POST() {
  try {
    const user = await createGuest();
    return json({ user });
  } catch (error) {
    return errorResponse(error);
  }
}
