"use client";

/**
 * Dice table layout adapted from Offline Casino DiceGame
 * (https://github.com/Piotrunius/Offline-Casino), MIT License,
 * Copyright (c) 2025-2026 Piotrunius.
 * The displayed roll, win check, and payout come from the ARCANE server.
 * Client-side Math.random settlement and admin cheats from the original were removed.
 */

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
  const [displayRoll, setDisplayRoll] = useState<number | null>(null);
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
    setResult(null);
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
      const started = Date.now();
      await new Promise<void>((resolve) => {
        const tick = () => {
          const progress = Math.min(1, (Date.now() - started) / 700);
          if (progress < 1) {
            setDisplayRoll(Math.round((data.roll + (1 - progress) * 17) * 100) / 100 % 100);
            requestAnimationFrame(tick);
          } else {
            setDisplayRoll(data.roll);
            resolve();
          }
        };
        tick();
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

  const marker = displayRoll ?? result?.roll ?? null;

  return (
    <AppShell>
      <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
        <section className="panel rise flex min-h-[420px] flex-col items-center justify-center p-6">
          <p className="text-sm uppercase tracking-[0.28em] text-[var(--blue)]">Dice</p>
          {result ? (
            <p className={`mt-4 text-lg ${result.won ? "text-[var(--good)]" : "text-[var(--bad)]"}`}>
              {result.won ? `Win ${result.multiplier.toFixed(2)}x · +${formatCredits(result.payout)}` : `Miss at ${result.roll.toFixed(2)}`}
            </p>
          ) : null}
          <div
            className={`mt-6 flex h-44 w-44 items-center justify-center rounded-3xl border-4 bg-black/50 text-5xl font-semibold ${
              result ? (result.won ? "border-emerald-400" : "border-rose-400") : "border-violet-400/40"
            }`}
          >
            {marker === null ? "??" : marker.toFixed(2)}
          </div>
          <div className="mt-10 w-full max-w-xl px-2">
            <div className="relative h-8 overflow-hidden rounded-full bg-white/10">
              {direction === "below" ? (
                <div className="absolute inset-y-0 left-0 bg-gradient-to-r from-violet-500 to-sky-400" style={{ width: `${target}%` }} />
              ) : (
                <div className="absolute inset-y-0 right-0 bg-gradient-to-l from-violet-500 to-sky-400" style={{ width: `${100 - target}%` }} />
              )}
              {marker !== null ? (
                <div className="absolute top-1/2 h-12 w-3 -translate-y-1/2 rounded-full bg-white" style={{ left: `calc(${marker}% - 6px)` }} />
              ) : null}
            </div>
            <div className="mt-2 flex justify-between font-mono text-xs text-[var(--muted)]">
              <span>0</span>
              <span>25</span>
              <span>50</span>
              <span>75</span>
              <span>100</span>
            </div>
          </div>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            {history.slice(0, 8).map((row) => (
              <span
                key={row.id}
                className={`rounded-xl px-3 py-2 text-sm ${row.status === "won" ? "bg-emerald-950/70 text-emerald-300" : "bg-rose-950/70 text-rose-300"}`}
              >
                {Number(row.details.roll).toFixed(2)}
              </span>
            ))}
          </div>
        </section>
        <form onSubmit={onSubmit} className="panel rise p-6">
          <p className="text-sm uppercase tracking-[0.28em] text-[var(--violet-2)]">Bet type</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" className={`btn ${direction === "below" ? "btn-primary" : "btn-ghost"}`} onClick={() => setDirection("below")}>
              Below
            </button>
            <button type="button" className={`btn ${direction === "above" ? "btn-primary" : "btn-ghost"}`} onClick={() => setDirection("above")}>
              Above
            </button>
          </div>
          <label className="mt-5 block text-sm text-[var(--muted)]">
            Target {target.toFixed(2)}
            <input
              className="mt-2 w-full"
              type="range"
              min={2}
              max={98}
              step={0.01}
              value={target}
              onChange={(e) => setTarget(Number(e.target.value))}
            />
          </label>
          <div className="mt-2 grid grid-cols-5 gap-2">
            {[10, 25, 50, 75, 90].map((value) => (
              <button key={value} type="button" className={`btn min-h-10 px-2 text-xs ${target === value ? "btn-primary" : "btn-ghost"}`} onClick={() => setTarget(value)}>
                {value}
              </button>
            ))}
          </div>
          <label className="mt-5 block text-sm text-[var(--muted)]">
            Bet
            <input className="field mt-2" type="number" min={1} value={bet} onChange={(e) => setBet(Number(e.target.value))} />
          </label>
          <div className="mt-4 space-y-2 rounded-xl bg-black/30 p-3 text-sm">
            <div className="flex justify-between">
              <span className="text-[var(--muted)]">Win chance</span>
              <span>{chance.toFixed(2)}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--muted)]">Multiplier</span>
              <span>{multiplier.toFixed(2)}x</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--muted)]">Profit on win</span>
              <span>{formatCredits(Math.max(0, Math.floor(bet * multiplier) - bet))}</span>
            </div>
          </div>
          {error ? <p className="mt-3 text-sm text-[var(--bad)]">{error}</p> : null}
          <button type="submit" disabled={busy} className="btn btn-primary mt-5 w-full">
            {busy ? "Rolling on server…" : direction === "below" ? `Roll below ${target.toFixed(2)}` : `Roll above ${target.toFixed(2)}`}
          </button>
        </form>
      </div>
    </AppShell>
  );
}
