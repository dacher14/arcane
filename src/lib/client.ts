export type SessionUser = {
  id: string;
  email: string | null;
  displayName: string;
  role: "player" | "admin";
  isGuest: boolean;
  balance: number;
  createdAt: string;
};

export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init?.headers ?? {}),
    },
    credentials: "same-origin",
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || "Request failed.");
  }
  return data;
}

export function formatCredits(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

export function notifySessionChanged(): void {
  window.dispatchEvent(new Event("arcane:session"));
}
