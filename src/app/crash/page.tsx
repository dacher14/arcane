"use client";

import { useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api, formatCredits, newIdempotencyKey, notifySessionChanged } from "@/lib/client";
import { crashMultiplierAt } from "@/lib/games/math";

type CrashState = {
  roundId: string | null;
  status: "idle" | "running" | "crashed" | "cashed_out";
  bet: number;
  startedAt: number | null;
  serverNow: number;
  multiplier: number;
  crashPoint: number | null;
  payout: number;
  balance: number;
};

type HistoryRow = {
  id: string;
  bet: number;
  payout: number;
  status: string;
  multiplier: string | number | null;
  details: { crashPoint?: number };
};

export default function CrashPage() {
  const [bet, setBet] = useState(100);
  const [state, setState] = useState<CrashState | null>(null);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [display, setDisplay] = useState(1);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const offset = useRef(0);

  async function load() {
    const data = await api<{ state: CrashState; history: HistoryRow[] }>("/api/games/crash");
    offset.current = data.state.serverNow - Date.now();
    setState(data.state);
    setHistory(data.history);
    setDisplay(data.state.multiplier);
    if (data.state.status !== "running") notifySessionChanged();
  }

  useEffect(() => {
    let cancelled = false;
    api<{ state: CrashState; history: HistoryRow[] }>("/api/games/crash")
      .then((data) => {
        if (cancelled) return;
        offset.current = data.state.serverNow - Date.now();
        setState(data.state);
        setHistory(data.history);
        setDisplay(data.state.multiplier);
        if (data.state.status !== "running") notifySessionChanged();
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load Crash.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (state?.status !== "running" || !state.startedAt) return;
    const timer = window.setInterval(() => {
      const now = Date.now() + offset.current;
      setDisplay(crashMultiplierAt(now - state.startedAt!));
    }, 50);
    const poll = window.setInterval(() => {
      load().catch(() => undefined);
    }, 400);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(poll);
    };
  }, [state?.status, state?.startedAt]);

  async function start() {
    setBusy(true);
    setError("");
    try {
      const data = await api<{ state: CrashState }>("/api/games/crash", {
        method: "POST",
        body: JSON.stringify({ action: "start", bet, idempotencyKey: newIdempotencyKey() }),
      });
      setState(data.state);
      setDisplay(data.state.multiplier);
      notifySessionChanged();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start the round.");
    } finally {
      setBusy(false);
    }
  }

  async function cashout() {
    setBusy(true);
    setError("");
    try {
      const data = await api<{ state: CrashState }>("/api/games/crash", {
        method: "POST",
        body: JSON.stringify({ action: "cashout", idempotencyKey: newIdempotencyKey() }),
      });
      setState(data.state);
      setDisplay(data.state.multiplier);
      notifySessionChanged();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cash out failed.");
    } finally {
      setBusy(false);
    }
  }

  const running = state?.status === "running";

  return (
    <AppShell>
      <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
        <section className="panel rise p-6">
          <p className="text-sm uppercase tracking-[0.28em] text-[var(--blue)]">Crash</p>
          <h1 className="mt-2 font-[family-name:var(--font-cinzel)] text-4xl">Ride the curve</h1>
          <div className="mt-8 rounded-[28px] border border-white/10 bg-black/30 px-4 py-10 text-center">
            <p className="text-sm text-[var(--muted)]">
              {running ? "Multiplier climbing" : state?.status === "crashed" ? "Crashed" : state?.status === "cashed_out" ? "Cashed out" : "Ready"}
            </p>
            <p className={`mt-3 font-[family-name:var(--font-geist-mono)] text-6xl ${running ? "pulse-mult text-[var(--blue)]" : ""}`}>
              {display.toFixed(2)}x
            </p>
            {state?.crashPoint ? (
              <p className="mt-3 text-sm text-[var(--muted)]">Crash point {state.crashPoint.toFixed(2)}x</p>
            ) : null}
            {state?.status === "cashed_out" ? (
              <p className="mt-2 text-[var(--good)]">Paid {formatCredits(state.payout)} DEMO CREDITS</p>
            ) : null}
          </div>
          <label className="mt-6 block text-sm text-[var(--muted)]">
            Bet
            <input
              className="field mt-2"
              type="number"
              min={1}
              value={bet}
              disabled={running}
              onChange={(e) => setBet(Number(e.target.value))}
            />
          </label>
          {error ? <p className="mt-3 text-sm text-[var(--bad)]">{error}</p> : null}
          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            <button type="button" className="btn btn-primary" disabled={busy || running} onClick={start}>
              Start round
            </button>
            <button type="button" className="btn btn-danger" disabled={busy || !running} onClick={cashout}>
              Cash out
            </button>
          </div>
        </section>
        <section className="panel rise p-6">
          <h2 className="text-xl">Round history</h2>
          <div className="mt-4 space-y-2">
            {history.length === 0 ? <p className="text-sm text-[var(--muted)]">No finished rounds yet.</p> : null}
            {history.map((row) => (
              <div key={row.id} className="flex items-center justify-between rounded-xl border border-white/8 px-3 py-2 text-sm">
                <span>
                  {row.status === "cashed_out" ? "Cashed" : "Crashed"} @ {Number(row.multiplier ?? row.details.crashPoint ?? 0).toFixed(2)}x
                </span>
                <span className={row.payout > 0 ? "text-[var(--good)]" : "text-[var(--bad)]"}>
                  {row.payout > 0 ? `+${formatCredits(row.payout)}` : `-${formatCredits(row.bet)}`}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
