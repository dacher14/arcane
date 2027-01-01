import { loginUser } from "@/lib/auth";
import { asString, errorResponse, json, readJson } from "@/lib/http";

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const user = await loginUser(asString(body.email), asString(body.password));
    return json({ user });
  } catch (error) {
    return errorResponse(error);
  }
}
