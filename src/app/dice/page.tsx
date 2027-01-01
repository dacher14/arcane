"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api, formatCredits, newIdempotencyKey, notifySessionChanged } from "@/lib/client";
import { diceMultiplier, diceWinChance } from "@/lib/games/math";

type DiceHistory = {
  id: string;
  bet: number;
  payout: number;
  status: string;
  details: { roll: number; target: number; direction: string; multiplier: number };
};

type DiceResult = {
  roll: number;
  won: boolean;
  payout: number;
  multiplier: number;
  balance: number;
};

export default function DicePage() {
  const [bet, setBet] = useState(100);
  const [target, setTarget] = useState(50);
  const [direction, setDirection] = useState<"above" | "below">("below");
  const [history, setHistory] = useState<DiceHistory[]>([]);
  const [result, setResult] = useState<DiceResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const chance = useMemo(() => diceWinChance(target, direction), [target, direction]);
  const multiplier = useMemo(() => diceMultiplier(target, direction), [target, direction]);

  async function load() {
    const data = await api<{ history: DiceHistory[] }>("/api/games/dice");
    setHistory(data.history);
  }

  useEffect(() => {
    let cancelled = false;
    api<{ history: DiceHistory[] }>("/api/games/dice")
      .then((data) => {
        if (!cancelled) setHistory(data.history);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load Dice.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = await api<DiceResult>("/api/games/dice", {
        method: "POST",
        body: JSON.stringify({
          bet,
          target,
          direction,
          idempotencyKey: newIdempotencyKey(),
        }),
      });
      setResult(data);
      notifySessionChanged();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The roll failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <form onSubmit={onSubmit} className="panel rise p-6">
          <p className="text-sm uppercase tracking-[0.28em] text-[var(--blue)]">Dice</p>
          <h1 className="mt-2 font-[family-name:var(--font-cinzel)] text-4xl">Call the roll</h1>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <label className="text-sm text-[var(--muted)]">
              Bet
              <input
                className="field mt-2"
                type="number"
                min={1}
                max={100000}
                value={bet}
                onChange={(e) => setBet(Number(e.target.value))}
              />
            </label>
            <label className="text-sm text-[var(--muted)]">
              Target
              <input
                className="field mt-2"
                type="number"
                min={2}
                max={98}
                step={0.01}
                value={target}
                onChange={(e) => setTarget(Number(e.target.value))}
              />
            </label>
          </div>
          <input
            className="mt-4 w-full"
            type="range"
            min={2}
            max={98}
            step={0.01}
            value={target}
            onChange={(e) => setTarget(Number(e.target.value))}
          />
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              className={`btn ${direction === "below" ? "btn-primary" : "btn-ghost"}`}
              onClick={() => setDirection("below")}
            >
              Below
            </button>
            <button
              type="button"
              className={`btn ${direction === "above" ? "btn-primary" : "btn-ghost"}`}
              onClick={() => setDirection("above")}
            >
              Above
            </button>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-2xl border border-white/10 p-4">
              <p className="text-[var(--muted)]">Win chance</p>
              <p className="mt-1 text-2xl">{chance.toFixed(2)}%</p>
            </div>
            <div className="rounded-2xl border border-white/10 p-4">
              <p className="text-[var(--muted)]">Multiplier</p>
              <p className="mt-1 text-2xl">{multiplier.toFixed(2)}x</p>
            </div>
          </div>
          {error ? <p className="mt-3 text-sm text-[var(--bad)]">{error}</p> : null}
          <button type="submit" disabled={busy} className="btn btn-primary mt-6 w-full">
            {busy ? "Rolling…" : "Roll on server"}
          </button>
          {result ? (
            <div className="mt-5 rounded-2xl border border-white/10 p-4">
              <p className="text-sm text-[var(--muted)]">Server roll</p>
              <p className={`mt-1 text-4xl ${result.won ? "text-[var(--good)]" : "text-[var(--bad)]"}`}>
                {result.roll.toFixed(2)}
              </p>
              <p className="mt-2 text-sm">
                {result.won ? `Won ${formatCredits(result.payout)} DEMO CREDITS` : "No payout this roll"}
              </p>
            </div>
          ) : null}
        </form>
        <section className="panel rise p-6">
          <h2 className="text-xl">Recent rolls</h2>
          <div className="mt-4 space-y-2">
            {history.length === 0 ? <p className="text-sm text-[var(--muted)]">No rolls yet.</p> : null}
            {history.map((row) => (
              <div key={row.id} className="flex items-center justify-between rounded-xl border border-white/8 px-3 py-2 text-sm">
                <span>
                  {Number(row.details.roll).toFixed(2)} · {row.details.direction} {Number(row.details.target).toFixed(2)}
                </span>
                <span className={row.status === "won" ? "text-[var(--good)]" : "text-[var(--bad)]"}>
                  {row.status === "won" ? `+${formatCredits(row.payout)}` : `-${formatCredits(row.bet)}`}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
