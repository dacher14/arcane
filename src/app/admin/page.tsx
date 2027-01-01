"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api, formatCredits } from "@/lib/client";

type Stats = {
  users: number;
  rounds: number;
  wagered: number;
  won: number;
  activity: Array<{
    id: string;
    game: string;
    status: string;
    bet: number;
    payout: number;
    display_name: string;
    created_at: string;
  }>;
};

export default function AdminPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<Stats>("/api/admin/stats")
      .then(setStats)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Admin access required."));
  }, []);

  return (
    <AppShell>
      <section className="rise">
        <p className="text-sm uppercase tracking-[0.28em] text-[var(--blue)]">Admin</p>
        <h1 className="mt-2 font-[family-name:var(--font-cinzel)] text-4xl">Platform desk</h1>
        {error ? <p className="mt-4 text-sm text-[var(--bad)]">{error}</p> : null}
        {stats ? (
          <>
            <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["Users", stats.users],
                ["Rounds", stats.rounds],
                ["Virtual wagered", stats.wagered],
                ["Virtual won", stats.won],
              ].map(([label, value]) => (
                <div key={String(label)} className="panel p-5">
                  <p className="text-sm text-[var(--muted)]">{label}</p>
                  <p className="mt-2 text-3xl">{formatCredits(Number(value))}</p>
                </div>
              ))}
            </div>
            <div className="panel mt-4 p-6">
              <h2 className="text-xl">Recent activity</h2>
              <div className="mt-4 space-y-2">
                {stats.activity.map((row) => (
                  <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/8 px-3 py-2 text-sm">
                    <span>
                      {row.display_name} · {row.game} · {row.status.replaceAll("_", " ")}
                    </span>
                    <span className="text-[var(--muted)]">
                      bet {formatCredits(row.bet)} · payout {formatCredits(row.payout)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : null}
      </section>
    </AppShell>
  );
}
