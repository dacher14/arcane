export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}

export function errorResponse(error: unknown): Response {
  if (error instanceof ApiError) {
    return json({ error: error.message }, error.status);
  }
  console.error(error);
  return json({ error: "Something went wrong. Please try again." }, 500);
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > 8_192) {
    throw new ApiError(413, "Request is too large.");
  }
  try {
    const body = (await request.json()) as unknown;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new ApiError(400, "Expected a JSON object.");
    }
    return body as Record<string, unknown>;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, "Invalid JSON body.");
  }
}

export function readIdempotencyKey(body: Record<string, unknown>, request: Request): string {
  const header = request.headers.get("idempotency-key")?.trim() ?? "";
  const fromBody = typeof body.idempotencyKey === "string" ? body.idempotencyKey.trim() : "";
  const key = header || fromBody;
  if (!/^[A-Za-z0-9._:-]{8,80}$/.test(key)) {
    throw new ApiError(400, "A valid idempotency key is required.");
  }
  return key;
}

export function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function asNumber(value: unknown): number {
  return typeof value === "number" ? value : Number.NaN;
}
