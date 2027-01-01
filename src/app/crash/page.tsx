"use client";

/**
 * Crash table layout adapted from Offline Casino CrashGame
 * (https://github.com/Piotrunius/Offline-Casino), MIT License,
 * Copyright (c) 2025-2026 Piotrunius.
 * Outcome generation, cash-out, and wallet settlement stay on the ARCANE server.
 * The original client used Math.random and local balance updates; those paths were removed.
 */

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
  const [autoCashout, setAutoCashout] = useState(2);
  const [state, setState] = useState<CrashState | null>(null);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [display, setDisplay] = useState(1);
  const [points, setPoints] = useState<Array<{ x: number; y: number }>>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const offset = useRef(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const autoRef = useRef(autoCashout);
  const cashing = useRef(false);
  const cashoutRef = useRef<() => Promise<void>>(async () => undefined);

  useEffect(() => {
    autoRef.current = autoCashout;
  }, [autoCashout]);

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
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load Crash.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function cashout() {
    if (cashing.current) return;
    cashing.current = true;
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
      cashing.current = false;
      setBusy(false);
    }
  }

  useEffect(() => {
    cashoutRef.current = cashout;
  });

  useEffect(() => {
    if (state?.status !== "running" || !state.startedAt) return;
    const startedAt = state.startedAt;
    const timer = window.setInterval(() => {
      const elapsed = (Date.now() + offset.current - startedAt) / 1000;
      const mult = crashMultiplierAt(elapsed * 1000);
      setDisplay(mult);
      setPoints((prev) => [...prev.slice(-80), { x: elapsed, y: mult }]);
      if (autoRef.current > 1 && mult >= autoRef.current) {
        void cashoutRef.current();
      }
    }, 50);
    const poll = window.setInterval(() => {
      load().catch(() => undefined);
    }, 400);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(poll);
    };
  }, [state?.status, state?.startedAt]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = "rgba(167, 139, 250, 0.18)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 5; i += 1) {
      const y = height - (height * i) / 4;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    if (points.length < 2) return;
    const crashed = state?.status === "crashed";
    const maxMult = Math.max(5, display * 1.2);
    const maxTime = Math.max(8, points[points.length - 1]?.x || 8);
    ctx.beginPath();
    ctx.strokeStyle = crashed ? "#fb7185" : display >= 2 ? "#38bdf8" : "#a78bfa";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    points.forEach((point, i) => {
      const x = (point.x / maxTime) * width;
      const y = height - ((point.y - 1) / (maxMult - 1)) * height;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }, [points, display, state?.status]);

  async function start() {
    setBusy(true);
    setError("");
    setPoints([{ x: 0, y: 1 }]);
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

  const running = state?.status === "running";

  return (
    <AppShell>
      <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
        <section className="panel rise flex min-h-[420px] flex-col items-center justify-center p-6">
          <p className="text-sm uppercase tracking-[0.28em] text-[var(--blue)]">Crash</p>
          <p
            className={`mt-4 font-[family-name:var(--font-geist-mono)] text-6xl sm:text-7xl ${
              state?.status === "crashed"
                ? "text-[var(--bad)]"
                : display >= 2
                  ? "text-[var(--blue)]"
                  : "text-[var(--violet-2)]"
            }`}
          >
            {display.toFixed(2)}x
          </p>
          <div className="mt-6 h-48 w-full max-w-lg overflow-hidden rounded-xl border border-white/10 bg-black/40">
            <canvas ref={canvasRef} width={500} height={200} className="h-full w-full" />
          </div>
          {state?.status === "cashed_out" ? (
            <p className="mt-5 text-[var(--good)]">Cashed out · paid {formatCredits(state.payout)} DEMO CREDITS</p>
          ) : null}
          {state?.status === "crashed" ? (
            <p className="mt-5 text-[var(--bad)]">Crashed at {state.crashPoint?.toFixed(2)}x</p>
          ) : null}
          {state?.crashPoint ? (
            <p className="mt-2 text-sm text-[var(--muted)]">Crash point {state.crashPoint.toFixed(2)}x</p>
          ) : null}
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {history.slice(0, 8).map((row) => (
              <span
                key={row.id}
                className={`rounded-lg px-3 py-1 text-sm ${
                  row.status === "cashed_out" ? "bg-emerald-950/70 text-emerald-300" : "bg-rose-950/70 text-rose-300"
                }`}
              >
                {Number(row.multiplier ?? row.details.crashPoint ?? 0).toFixed(2)}x
              </span>
            ))}
          </div>
        </section>
        <section className="panel rise p-6">
          <label className="text-sm text-[var(--muted)]">
            Auto cash out: {autoCashout > 1 ? `${autoCashout.toFixed(2)}x` : "Off"}
            <input
              className="mt-2 w-full"
              type="range"
              min={0}
              max={10}
              step={0.1}
              value={autoCashout}
              disabled={running}
              onChange={(e) => setAutoCashout(Number(e.target.value))}
            />
          </label>
          <div className="mt-2 grid grid-cols-5 gap-1">
            {[0, 1.5, 2, 3, 5].map((value) => (
              <button
                key={value}
                type="button"
                className={`btn min-h-10 px-2 text-xs ${autoCashout === value ? "btn-primary" : "btn-ghost"}`}
                disabled={running}
                onClick={() => setAutoCashout(value)}
              >
                {value === 0 ? "Off" : `${value}x`}
              </button>
            ))}
          </div>
          <label className="mt-5 block text-sm text-[var(--muted)]">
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
          <div className="mt-2 grid grid-cols-4 gap-2">
            <button type="button" className="btn btn-ghost min-h-10 text-xs" disabled={running} onClick={() => setBet(1)}>
              Min
            </button>
            <button type="button" className="btn btn-ghost min-h-10 text-xs" disabled={running} onClick={() => setBet(Math.max(1, Math.floor(bet / 2)))}>
              Half
            </button>
            <button type="button" className="btn btn-ghost min-h-10 text-xs" disabled={running} onClick={() => setBet(bet * 2)}>
              2x
            </button>
            <button type="button" className="btn btn-ghost min-h-10 text-xs" disabled={running} onClick={() => setBet(1000)}>
              1000
            </button>
          </div>
          <p className="mt-4 text-sm text-[var(--muted)]">
            Current value{" "}
            {formatCredits(state?.status === "crashed" ? 0 : Math.floor(bet * display))} DEMO CREDITS
          </p>
          {error ? <p className="mt-3 text-sm text-[var(--bad)]">{error}</p> : null}
          {running ? (
            <button type="button" className="btn btn-danger mt-5 w-full" disabled={busy} onClick={() => void cashout()}>
              Cash out {formatCredits(Math.floor(bet * display))}
            </button>
          ) : (
            <button type="button" className="btn btn-primary mt-5 w-full" disabled={busy} onClick={() => void start()}>
              Start round
            </button>
          )}
          <p className="mt-4 text-xs text-[var(--muted)]">
            The crash point is generated on the server and stays hidden until the round ends.
          </p>
        </section>
      </div>
    </AppShell>
  );
}
