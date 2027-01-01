"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api, formatCredits, newIdempotencyKey, notifySessionChanged } from "@/lib/client";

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

  return (
    <AppShell>
      <div className="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
        <section className="panel rise p-6">
          <p className="text-sm uppercase tracking-[0.28em] text-[var(--blue)]">Mines</p>
          <h1 className="mt-2 font-[family-name:var(--font-cinzel)] text-4xl">Open the vault</h1>
          <label className="mt-6 block text-sm text-[var(--muted)]">
            Bet
            <input className="field mt-2" type="number" min={1} value={bet} disabled={active} onChange={(e) => setBet(Number(e.target.value))} />
          </label>
          <label className="mt-4 block text-sm text-[var(--muted)]">
            Mines: {mines}
            <input
              className="mt-2 w-full"
              type="range"
              min={1}
              max={24}
              value={mines}
              disabled={active}
              onChange={(e) => setMines(Number(e.target.value))}
            />
          </label>
          <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-2xl border border-white/10 p-4">
              <p className="text-[var(--muted)]">Multiplier</p>
              <p className="mt-1 text-2xl">{(state?.multiplier ?? 1).toFixed(2)}x</p>
            </div>
            <div className="rounded-2xl border border-white/10 p-4">
              <p className="text-[var(--muted)]">Potential win</p>
              <p className="mt-1 text-2xl">{formatCredits(state?.potentialWin ?? 0)}</p>
            </div>
          </div>
          {state?.nextMultiplier ? (
            <p className="mt-3 text-sm text-[var(--muted)]">Next safe tile: {state.nextMultiplier.toFixed(2)}x</p>
          ) : null}
          {error ? <p className="mt-3 text-sm text-[var(--bad)]">{error}</p> : null}
          <div className="mt-5 grid gap-2">
            <button type="button" className="btn btn-primary" disabled={busy || active} onClick={start}>
              Start round
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={busy || !active || (state?.revealed.length ?? 0) < 1}
              onClick={cashout}
            >
              Cash out
            </button>
          </div>
          {state && state.status !== "active" ? (
            <p className={`mt-4 text-sm ${state.payout > 0 ? "text-[var(--good)]" : "text-[var(--bad)]"}`}>
              {state.status === "lost" ? "Mine hit. Round lost." : `Settled for ${formatCredits(state.payout)} DEMO CREDITS.`}
            </p>
          ) : null}
        </section>
        <section className="panel rise p-6">
          <div className="grid grid-cols-5 gap-2 sm:gap-3">
            {Array.from({ length: 25 }, (_, cell) => {
              const revealed = state?.revealed.includes(cell) ?? false;
              const mine = state?.minePositions?.includes(cell) ?? false;
              const hit = state?.hitMine === cell;
              const className = `mine-cell ${revealed && !hit ? "safe" : ""} ${hit || (mine && state?.status !== "active") ? "boom" : ""}`;
              return (
                <button
                  key={cell}
                  type="button"
                  className={className}
                  disabled={!active || revealed || busy}
                  onClick={() => reveal(cell)}
                >
                  {hit || (mine && state?.status !== "active") ? "✹" : revealed ? "◆" : ""}
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
