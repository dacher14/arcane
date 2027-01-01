"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api, formatCredits, newIdempotencyKey, notifySessionChanged } from "@/lib/client";

type Tx = {
  id: string;
  kind: string;
  amount: number;
  balance_after: number;
  game: string | null;
  created_at: string;
};

export default function WalletPage() {
  const [balance, setBalance] = useState(0);
  const [transactions, setTransactions] = useState<Tx[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const data = await api<{ balance: number; transactions: Tx[] }>("/api/wallet");
    setBalance(data.balance);
    setTransactions(data.transactions);
  }

  useEffect(() => {
    let cancelled = false;
    api<{ balance: number; transactions: Tx[] }>("/api/wallet")
      .then((data) => {
        if (cancelled) return;
        setBalance(data.balance);
        setTransactions(data.transactions);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load the wallet.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function reset() {
    setBusy(true);
    setError("");
    try {
      await api("/api/wallet/reset", {
        method: "POST",
        body: JSON.stringify({ idempotencyKey: newIdempotencyKey() }),
      });
      notifySessionChanged();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <div className="grid gap-4 lg:grid-cols-[0.8fr_1.2fr]">
        <section className="panel rise p-6">
          <p className="text-sm uppercase tracking-[0.28em] text-[var(--blue)]">Demo wallet</p>
          <h1 className="mt-2 font-[family-name:var(--font-cinzel)] text-4xl">DEMO CREDITS</h1>
          <p className="mt-6 font-[family-name:var(--font-geist-mono)] text-5xl text-[var(--violet-2)]">
            {formatCredits(balance)}
          </p>
          <p className="mt-3 text-sm text-[var(--muted)]">
            Virtual balance only. Reset restores the classroom starting amount of 10,000.
          </p>
          {error ? <p className="mt-3 text-sm text-[var(--bad)]">{error}</p> : null}
          <button type="button" className="btn btn-ghost mt-6" disabled={busy} onClick={reset}>
            {busy ? "Resetting…" : "Reset to 10,000"}
          </button>
        </section>
        <section className="panel rise p-6">
          <h2 className="text-xl">Transaction log</h2>
          <div className="mt-4 space-y-2">
            {transactions.map((tx) => (
              <div key={tx.id} className="flex items-center justify-between rounded-xl border border-white/8 px-3 py-2 text-sm">
                <div>
                  <p>{tx.kind.replaceAll("_", " ")}</p>
                  <p className="text-xs text-[var(--muted)]">{new Date(tx.created_at).toLocaleString()}</p>
                </div>
                <div className="text-right">
                  <p className={tx.amount >= 0 ? "text-[var(--good)]" : "text-[var(--bad)]"}>
                    {tx.amount >= 0 ? "+" : ""}
                    {formatCredits(tx.amount)}
                  </p>
                  <p className="text-xs text-[var(--muted)]">{formatCredits(tx.balance_after)}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
