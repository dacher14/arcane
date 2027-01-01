"use client";

import Link from "next/link";
import { AppShell } from "@/components/AppShell";

const games = [
  {
    href: "/crash",
    title: "Crash",
    tag: "Live multiplier",
    copy: "The curve rises until the hidden crash point. Cash out while the round is still alive.",
  },
  {
    href: "/mines",
    title: "Mines",
    tag: "5×5 vault",
    copy: "Choose the mine density, reveal safe tiles, and lock the payout before a mine appears.",
  },
  {
    href: "/dice",
    title: "Dice",
    tag: "Above / Below",
    copy: "Set the target, inspect win chance and multiplier, then let the server roll.",
  },
];

export default function LobbyPage() {
  return (
    <AppShell>
      <div className="rise">
        <p className="text-sm uppercase tracking-[0.28em] text-[var(--blue)]">Lobby</p>
        <h1 className="mt-2 font-[family-name:var(--font-cinzel)] text-4xl">Choose a table</h1>
        <p className="mt-3 max-w-2xl text-[var(--muted)]">
          Three complete modes, all settled on the server with DEMO CREDITS. Open a table and play a full round.
        </p>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {games.map((game) => (
            <Link key={game.href} href={game.href} className="panel p-6 transition hover:-translate-y-1">
              <p className="text-xs uppercase tracking-[0.22em] text-[var(--violet-2)]">{game.tag}</p>
              <h2 className="mt-3 font-[family-name:var(--font-cinzel)] text-3xl">{game.title}</h2>
              <p className="mt-3 text-sm leading-6 text-[var(--muted)]">{game.copy}</p>
              <span className="btn btn-primary mt-6 w-full">Enter {game.title}</span>
            </Link>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
