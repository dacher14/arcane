import { registerUser } from "@/lib/auth";
import { asString, errorResponse, json, readJson } from "@/lib/http";

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const user = await registerUser({
      email: asString(body.email),
      password: asString(body.password),
      displayName: asString(body.displayName),
    });
    return json({ user });
  } catch (error) {
    return errorResponse(error);
  }
}
