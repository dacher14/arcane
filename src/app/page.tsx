"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";

const modes = [
  {
    href: "/crash",
    title: "Crash",
    copy: "Watch the multiplier climb and cash out before the server-side crash point.",
  },
  {
    href: "/mines",
    title: "Mines",
    copy: "Open a 5×5 vault, set the mine count, and bank the rising DEMO CREDIT payout.",
  },
  {
    href: "/dice",
    title: "Dice",
    copy: "Pick a target, choose Above or Below, and see the roll settle on the server.",
  },
];

export default function LandingPage() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function guest() {
    setBusy(true);
    setError("");
    try {
      await api("/api/auth/guest", { method: "POST", body: "{}" });
      router.push("/lobby");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start a guest session.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-full flex-col">
      <div className="notice px-4 py-2 text-center text-xs tracking-wide sm:text-sm">
        Educational simulation, virtual credits only. No deposits, withdrawals, or cash value.
      </div>
      <header className="shell flex items-center justify-between py-5">
        <span className="font-[family-name:var(--font-cinzel)] text-xl tracking-[0.28em]">ARCANE</span>
        <div className="flex gap-2">
          <Link href="/login" className="btn btn-ghost min-h-10 px-4 text-sm">
            Sign in
          </Link>
          <Link href="/register" className="btn btn-primary min-h-10 px-4 text-sm">
            Create account
          </Link>
        </div>
      </header>
      <main className="shell flex-1 pb-16">
        <section className="rise grid items-center gap-10 py-10 lg:grid-cols-[1.15fr_0.85fr]">
          <div>
            <p className="mb-4 text-sm uppercase tracking-[0.32em] text-[var(--blue)]">University MVP</p>
            <h1 className="font-[family-name:var(--font-cinzel)] text-5xl leading-tight sm:text-6xl">
              <span className="glow-text">A private arcade for virtual credits.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-[var(--muted)]">
              ARCANE is a finished classroom demo of three server-authoritative games. Every account starts with
              10,000 DEMO CREDITS. Nothing here can be bought, sold, or withdrawn.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <button type="button" onClick={guest} disabled={busy} className="btn btn-primary">
                {busy ? "Opening guest table…" : "Play as guest"}
              </button>
              <Link href="/register" className="btn btn-ghost">
                Register with email
              </Link>
            </div>
            {error ? <p className="mt-3 text-sm text-[var(--bad)]">{error}</p> : null}
          </div>
          <div className="panel rise p-6">
            <p className="text-sm text-[var(--muted)]">Starting bankroll</p>
            <p className="mt-2 font-[family-name:var(--font-geist-mono)] text-4xl text-[var(--violet-2)]">10,000</p>
            <p className="text-sm tracking-[0.2em] text-[var(--blue)]">DEMO CREDITS</p>
            <ul className="mt-6 space-y-3 text-sm text-[var(--muted)]">
              <li>Server decides every Crash, Mines, and Dice result.</li>
              <li>Wallet updates are atomic and idempotent.</li>
              <li>History, profile, and a protected admin desk are included.</li>
            </ul>
          </div>
        </section>
        <section className="grid gap-4 md:grid-cols-3">
          {modes.map((mode) => (
            <Link key={mode.href} href={mode.href} className="panel rise p-6 transition hover:-translate-y-1">
              <h2 className="font-[family-name:var(--font-cinzel)] text-2xl">{mode.title}</h2>
              <p className="mt-3 text-sm leading-6 text-[var(--muted)]">{mode.copy}</p>
            </Link>
          ))}
        </section>
      </main>
      <footer className="shell py-8 text-center text-xs text-[var(--muted)]">
        ARCANE is a university demonstration with virtual credits only. Crash, Mines, and Dice table layouts are adapted
        from Offline Casino by Piotrunius, used under the MIT License.
      </footer>
    </div>
  );
}
