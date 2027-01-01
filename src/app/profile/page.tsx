"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api, formatCredits, type SessionUser } from "@/lib/client";

export default function ProfilePage() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ user: SessionUser | null }>("/api/me")
      .then((data) => setUser(data.user))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load the profile."));
  }, []);

  return (
    <AppShell>
      <section className="panel rise max-w-xl p-6">
        <p className="text-sm uppercase tracking-[0.28em] text-[var(--blue)]">Profile</p>
        <h1 className="mt-2 font-[family-name:var(--font-cinzel)] text-4xl">{user?.displayName ?? "Player"}</h1>
        {error ? <p className="mt-3 text-sm text-[var(--bad)]">{error}</p> : null}
        {user ? (
          <dl className="mt-6 space-y-3 text-sm">
            <div className="flex justify-between gap-4 border-b border-white/8 pb-3">
              <dt className="text-[var(--muted)]">Email</dt>
              <dd>{user.email ?? "Guest session"}</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-white/8 pb-3">
              <dt className="text-[var(--muted)]">Account type</dt>
              <dd>{user.isGuest ? "Guest" : user.role === "admin" ? "Admin" : "Registered"}</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-white/8 pb-3">
              <dt className="text-[var(--muted)]">Balance</dt>
              <dd>{formatCredits(user.balance)} DEMO CREDITS</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[var(--muted)]">Joined</dt>
              <dd>{new Date(user.createdAt).toLocaleString()}</dd>
            </div>
          </dl>
        ) : null}
      </section>
    </AppShell>
  );
}
