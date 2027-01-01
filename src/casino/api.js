export async function casinoRequest(path, body) {
  const response = await fetch(path, {
    method: body ? "POST" : "GET",
    headers: body ? { "content-type": "application/json" } : undefined,
    credentials: "same-origin",
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}

export function newKey() {
  return crypto.randomUUID();
}

export async function playInstant(game, bet, params = {}) {
  return casinoRequest("/api/casino", {
    game,
    action: "play",
    bet,
    params,
    idempotencyKey: newKey(),
  });
}

export async function playRound(game, action, extra = {}) {
  return casinoRequest("/api/casino", {
    game,
    action,
    idempotencyKey: newKey(),
    ...extra,
  });
}
