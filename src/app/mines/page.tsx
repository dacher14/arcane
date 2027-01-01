"use client";

/**
 * Mines table layout adapted from Offline Casino MinesGame
 * (https://github.com/Piotrunius/Offline-Casino), MIT License,
 * Copyright (c) 2025-2026 Piotrunius.
 * Mine positions, reveals, multipliers, and cash-out are decided by the ARCANE server.
 * The original client generated mines with Math.random and updated a local balance.
 */

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api, formatCredits, newIdempotencyKey, notifySessionChanged } from "@/lib/client";
import { minesMultiplier } from "@/lib/games/math";

type MinesState = {
  roundId: string;
  status: string;
  bet: number;
  mines: number;
  revealed: number[];
  hitMine: number | null;
  minePositions: number[] | null;
  multiplier: number;
  nextMultiplier: number | null;
  potentialWin: number;
  payout: number;
  balance: number;
};

export default function MinesPage() {
  const [bet, setBet] = useState(100);
  const [mines, setMines] = useState(3);
  const [state, setState] = useState<MinesState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api<{ state: MinesState | null }>("/api/games/mines")
      .then((data) => {
        if (!cancelled) setState(data.state);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load Mines.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function start() {
    setBusy(true);
    setError("");
    try {
      const data = await api<{ state: MinesState }>("/api/games/mines", {
        method: "POST",
        body: JSON.stringify({ action: "start", bet, mines, idempotencyKey: newIdempotencyKey() }),
      });
      setState(data.state);
      notifySessionChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start Mines.");
    } finally {
      setBusy(false);
    }
  }

  async function reveal(cell: number) {
    if (!state || state.status !== "active" || busy) return;
    setBusy(true);
    setError("");
    try {
      const data = await api<{ state: MinesState }>("/api/games/mines", {
        method: "POST",
        body: JSON.stringify({ action: "reveal", cell }),
      });
      setState(data.state);
      notifySessionChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open that cell.");
    } finally {
      setBusy(false);
    }
  }

  async function cashout() {
    setBusy(true);
    setError("");
    try {
      const data = await api<{ state: MinesState }>("/api/games/mines", {
        method: "POST",
        body: JSON.stringify({ action: "cashout", idempotencyKey: newIdempotencyKey() }),
      });
      setState(data.state);
      notifySessionChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cash out failed.");
    } finally {
      setBusy(false);
    }
  }

  const active = state?.status === "active";
  const revealed = state?.revealed.length ?? 0;

  return (
    <AppShell>
      <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
        <section className="panel rise flex min-h-[420px] flex-col items-center justify-center p-6">
          <p className="mb-4 text-sm uppercase tracking-[0.28em] text-[var(--blue)]">Mines · 5×5</p>
          <div className="grid grid-cols-5 gap-2">
            {Array.from({ length: 25 }, (_, cell) => {
              const open = state?.revealed.includes(cell) ?? false;
              const mine = state?.minePositions?.includes(cell) ?? false;
              const hit = state?.hitMine === cell;
              const showMine = hit || (mine && state?.status !== "active");
              return (
                <button
                  key={cell}
                  type="button"
                  className={`mine-cell h-12 w-12 text-lg sm:h-14 sm:w-14 ${open && !hit ? "safe" : ""} ${showMine ? "boom" : ""}`}
                  disabled={!active || open || busy}
                  onClick={() => reveal(cell)}
                >
                  {showMine ? "✹" : open ? "◆" : active ? "" : "?"}
                </button>
              );
            })}
          </div>
          {active && revealed > 0 ? (
            <div className="mt-6 text-center">
              <p className="text-4xl text-[var(--good)]">{(state?.multiplier ?? 1).toFixed(2)}x</p>
              {state?.nextMultiplier ? <p className="mt-1 text-sm text-[var(--muted)]">Next {state.nextMultiplier.toFixed(2)}x</p> : null}
            </div>
          ) : null}
          {state && state.status !== "active" ? (
            <p className={`mt-5 text-lg ${state.payout > 0 ? "text-[var(--good)]" : "text-[var(--bad)]"}`}>
              {state.status === "lost" ? "Mine hit." : `Cashed ${Number(state.multiplier).toFixed(2)}x · ${formatCredits(state.payout)}`}
            </p>
          ) : null}
        </section>
        <section className="panel rise p-6">
          <label className="block text-sm text-[var(--muted)]">
            Mines: {mines}
            <input className="mt-2 w-full" type="range" min={1} max={24} value={mines} disabled={active} onChange={(e) => setMines(Number(e.target.value))} />
          </label>
          <div className="mt-2 grid grid-cols-5 gap-2">
            {[1, 3, 5, 10, 15].map((value) => (
              <button key={value} type="button" className={`btn min-h-10 px-2 text-xs ${mines === value ? "btn-primary" : "btn-ghost"}`} disabled={active} onClick={() => setMines(value)}>
                {value}
              </button>
            ))}
          </div>
          <label className="mt-5 block text-sm text-[var(--muted)]">
            Bet
            <input className="field mt-2" type="number" min={1} value={bet} disabled={active} onChange={(e) => setBet(Number(e.target.value))} />
          </label>
          <div className="mt-4 space-y-2 rounded-xl bg-black/30 p-3 text-sm">
            <div className="flex justify-between">
              <span className="text-[var(--muted)]">Safe tiles</span>
              <span>{25 - mines}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--muted)]">First safe tile</span>
              <span>{minesMultiplier(mines, 1).toFixed(2)}x</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--muted)]">Current win</span>
              <span>{formatCredits(state?.potentialWin ?? 0)}</span>
            </div>
          </div>
          {error ? <p className="mt-3 text-sm text-[var(--bad)]">{error}</p> : null}
          {active ? (
            <button type="button" className="btn btn-danger mt-5 w-full" disabled={busy || revealed < 1} onClick={() => void cashout()}>
              Cash out {formatCredits(state?.potentialWin ?? 0)}
            </button>
          ) : (
            <button type="button" className="btn btn-primary mt-5 w-full" disabled={busy} onClick={() => void start()}>
              Start game
            </button>
          )}
        </section>
      </div>
    </AppShell>
  );
}
