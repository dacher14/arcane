import { cookies } from "next/headers";
import { sql, withTransaction } from "./db";
import { ApiError } from "./http";
import { hashPassword, hashToken, newToken, safeEqual, verifyPassword } from "./password";
import { STARTING_BALANCE } from "./games/math";

export const SESSION_COOKIE = "arcane_session";
const SESSION_DAYS = 14;

export type PublicUser = {
  id: string;
  email: string | null;
  displayName: string;
  role: "player" | "admin";
  isGuest: boolean;
  balance: number;
  createdAt: string;
};

type UserRow = {
  id: string;
  email: string | null;
  password_hash: string | null;
  display_name: string;
  role: "player" | "admin";
  is_guest: boolean;
  balance: number;
  created_at: Date | string;
};

function toPublic(row: UserRow): PublicUser {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    isGuest: row.is_guest,
    balance: Number(row.balance),
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function cookieSecure(): boolean {
  // Published hosts terminate HTTPS. Local `next start` is plain HTTP, and a
  // Secure cookie would never be stored, which would break sign-in.
  return Boolean(process.env.CURSOR_APP_ID?.trim());
}

export async function setSessionCookie(token: string): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: cookieSecure(),
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: cookieSecure(),
    path: "/",
    maxAge: 0,
  });
}

async function createSession(userId: string): Promise<string> {
  const token = newToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await sql(
    "insert into sessions (token_hash, user_id, expires_at) values ($1, $2, $3)",
    [hashToken(token), userId, expires.toISOString()],
  );
  return token;
}

export async function getSessionUser(): Promise<PublicUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const rows = await sql<UserRow>(
    `select u.id, u.email, u.password_hash, u.display_name, u.role, u.is_guest, u.balance, u.created_at
     from sessions s
     join users u on u.id = s.user_id
     where s.token_hash = $1 and s.expires_at > now()`,
    [hashToken(token)],
  );
  return rows[0] ? toPublic(rows[0]) : null;
}

export async function requireUser(): Promise<PublicUser> {
  const user = await getSessionUser();
  if (!user) throw new ApiError(401, "Sign in to continue.");
  return user;
}

export async function requireAdmin(): Promise<PublicUser> {
  const user = await requireUser();
  if (user.role !== "admin") throw new ApiError(403, "Admin access required.");
  return user;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function validEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 120;
}

function adminEmail(): string {
  return (process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
}

function adminPassword(): string {
  return process.env.ADMIN_PASSWORD ?? "";
}

async function ensureAdminUser(): Promise<UserRow> {
  const email = adminEmail();
  const existing = await sql<UserRow>(
    "select id, email, password_hash, display_name, role, is_guest, balance, created_at from users where email = $1",
    [email],
  );
  if (existing[0]) {
    if (existing[0].role !== "admin") {
      await sql("update users set role = 'admin' where id = $1", [existing[0].id]);
      existing[0].role = "admin";
    }
    return existing[0];
  }
  const id = crypto.randomUUID();
  const passwordHash = await hashPassword(adminPassword() || newToken());
  await withTransaction(async (tx) => {
    await tx.query(
      `insert into users (id, email, password_hash, display_name, role, is_guest, balance)
       values ($1, $2, $3, $4, 'admin', false, $5)`,
      [id, email, passwordHash, "ARCANE Admin", STARTING_BALANCE],
    );
    await tx.query(
      `insert into wallet_transactions (id, user_id, kind, amount, balance_after)
       values ($1, $2, 'signup_grant', $3, $3)`,
      [crypto.randomUUID(), id, STARTING_BALANCE],
    );
  });
  const created = await sql<UserRow>(
    "select id, email, password_hash, display_name, role, is_guest, balance, created_at from users where id = $1",
    [id],
  );
  return created[0];
}

export async function registerUser(input: {
  email: string;
  password: string;
  displayName: string;
}): Promise<PublicUser> {
  const email = normalizeEmail(input.email);
  const displayName = input.displayName.trim();
  if (!validEmail(email)) throw new ApiError(400, "Enter a valid email address.");
  if (input.password.length < 8 || input.password.length > 72) {
    throw new ApiError(400, "Password must be 8 to 72 characters.");
  }
  if (displayName.length < 2 || displayName.length > 32) {
    throw new ApiError(400, "Display name must be 2 to 32 characters.");
  }
  if (adminEmail() && email === adminEmail()) {
    throw new ApiError(400, "That email cannot be registered.");
  }
  const taken = await sql("select id from users where email = $1", [email]);
  if (taken[0]) throw new ApiError(409, "An account with that email already exists.");

  const id = crypto.randomUUID();
  const passwordHash = await hashPassword(input.password);
  await withTransaction(async (tx) => {
    await tx.query(
      `insert into users (id, email, password_hash, display_name, role, is_guest, balance)
       values ($1, $2, $3, $4, 'player', false, $5)`,
      [id, email, passwordHash, displayName, STARTING_BALANCE],
    );
    await tx.query(
      `insert into wallet_transactions (id, user_id, kind, amount, balance_after)
       values ($1, $2, 'signup_grant', $3, $3)`,
      [crypto.randomUUID(), id, STARTING_BALANCE],
    );
  });
  const token = await createSession(id);
  await setSessionCookie(token);
  const user = await getSessionUser();
  if (!user) throw new ApiError(500, "Account created, but the session failed.");
  return user;
}

export async function loginUser(emailRaw: string, password: string): Promise<PublicUser> {
  const email = normalizeEmail(emailRaw);
  if (!validEmail(email) || password.length === 0) {
    throw new ApiError(400, "Enter your email and password.");
  }

  if (adminEmail() && adminPassword() && email === adminEmail() && safeEqual(password, adminPassword())) {
    const admin = await ensureAdminUser();
    const token = await createSession(admin.id);
    await setSessionCookie(token);
    return toPublic({ ...admin, role: "admin" });
  }

  const rows = await sql<UserRow>(
    "select id, email, password_hash, display_name, role, is_guest, balance, created_at from users where email = $1",
    [email],
  );
  const row = rows[0];
  if (!row || !row.password_hash || !(await verifyPassword(password, row.password_hash))) {
    throw new ApiError(401, "Email or password is incorrect.");
  }
  const token = await createSession(row.id);
  await setSessionCookie(token);
  return toPublic(row);
}

export async function createGuest(): Promise<PublicUser> {
  const id = crypto.randomUUID();
  const suffix = newToken().slice(0, 4).toUpperCase();
  await withTransaction(async (tx) => {
    await tx.query(
      `insert into users (id, email, password_hash, display_name, role, is_guest, balance)
       values ($1, null, null, $2, 'player', true, $3)`,
      [id, `Guest ${suffix}`, STARTING_BALANCE],
    );
    await tx.query(
      `insert into wallet_transactions (id, user_id, kind, amount, balance_after)
       values ($1, $2, 'signup_grant', $3, $3)`,
      [crypto.randomUUID(), id, STARTING_BALANCE],
    );
  });
  const token = await createSession(id);
  await setSessionCookie(token);
  const user = await getSessionUser();
  if (!user) throw new ApiError(500, "Guest session failed.");
  return user;
}

export async function logoutUser(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await sql("delete from sessions where token_hash = $1", [hashToken(token)]);
  }
  await clearSessionCookie();
}
