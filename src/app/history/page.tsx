"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api, formatCredits } from "@/lib/client";

type Round = {
  id: string;
  game: string;
  status: string;
  bet: number;
  payout: number;
  multiplier: string | number | null;
  created_at: string;
};

export default function HistoryPage() {
  const [rounds, setRounds] = useState<Round[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ rounds: Round[] }>("/api/history")
      .then((data) => setRounds(data.rounds))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load history."));
  }, []);

  return (
    <AppShell>
      <section className="panel rise p-6">
        <p className="text-sm uppercase tracking-[0.28em] text-[var(--blue)]">Game history</p>
        <h1 className="mt-2 font-[family-name:var(--font-cinzel)] text-4xl">Your rounds</h1>
        {error ? <p className="mt-3 text-sm text-[var(--bad)]">{error}</p> : null}
        <div className="history-cards mt-6">
          {rounds.map((round) => (
            <div key={round.id} className="rounded-xl border border-white/8 px-3 py-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="capitalize">{round.game}</span>
                <span>{round.status.replaceAll("_", " ")}</span>
              </div>
              <p className="mt-1 text-xs text-[var(--muted)]">{new Date(round.created_at).toLocaleString()}</p>
              <p className="mt-2">
                Bet {formatCredits(round.bet)} · Payout {formatCredits(round.payout)}
                {round.multiplier ? ` · ${Number(round.multiplier).toFixed(2)}x` : ""}
              </p>
            </div>
          ))}
        </div>
        <div className="history-table mt-6 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-[var(--muted)]">
              <tr>
                <th className="pb-3 font-medium">When</th>
                <th className="pb-3 font-medium">Game</th>
                <th className="pb-3 font-medium">Status</th>
                <th className="pb-3 font-medium">Bet</th>
                <th className="pb-3 font-medium">Payout</th>
                <th className="pb-3 font-medium">Multiplier</th>
              </tr>
            </thead>
            <tbody>
              {rounds.map((round) => (
                <tr key={round.id} className="border-t border-white/8">
                  <td className="py-3">{new Date(round.created_at).toLocaleString()}</td>
                  <td className="py-3 capitalize">{round.game}</td>
                  <td className="py-3">{round.status.replaceAll("_", " ")}</td>
                  <td className="py-3">{formatCredits(round.bet)}</td>
                  <td className="py-3">{formatCredits(round.payout)}</td>
                  <td className="py-3">{round.multiplier ? `${Number(round.multiplier).toFixed(2)}x` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rounds.length === 0 && !error ? <p className="text-sm text-[var(--muted)]">No rounds yet.</p> : null}
        </div>
      </section>
    </AppShell>
  );
}
