"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, formatCredits, type SessionUser } from "@/lib/client";

const links = [
  { href: "/lobby", label: "Lobby" },
  { href: "/crash", label: "Crash" },
  { href: "/mines", label: "Mines" },
  { href: "/dice", label: "Dice" },
  { href: "/wallet", label: "Wallet" },
  { href: "/history", label: "History" },
];

export function AppShell({
  children,
  requireAuth = true,
}: {
  children: React.ReactNode;
  requireAuth?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api<{ user: SessionUser | null }>("/api/me")
      .then((data) => {
        if (cancelled) return;
        setUser(data.user);
        setReady(true);
        if (requireAuth && !data.user) router.replace("/login");
      })
      .catch(() => {
        if (cancelled) return;
        setReady(true);
        if (requireAuth) router.replace("/login");
      });
    return () => {
      cancelled = true;
    };
  }, [pathname, requireAuth, router]);

  useEffect(() => {
    function refreshBalance() {
      api<{ user: SessionUser | null }>("/api/me")
        .then((data) => setUser(data.user))
        .catch(() => undefined);
    }
    window.addEventListener("arcane:session", refreshBalance);
    window.addEventListener("focus", refreshBalance);
    return () => {
      window.removeEventListener("arcane:session", refreshBalance);
      window.removeEventListener("focus", refreshBalance);
    };
  }, []);

  async function logout() {
    await api("/api/auth/logout", { method: "POST", body: "{}" });
    setUser(null);
    router.push("/");
  }

  return (
    <div className="flex min-h-full flex-col">
      <div className="notice px-4 py-2 text-center text-xs tracking-wide sm:text-sm">
        Educational simulation, virtual credits only. No deposits, withdrawals, or cash value.
      </div>
      <header className="sticky top-0 z-20 border-b border-white/5 bg-[#07070b]/80 backdrop-blur-xl">
        <div className="shell flex items-center justify-between gap-3 py-3">
          <Link href={user ? "/lobby" : "/"} className="shrink-0 font-[family-name:var(--font-cinzel)] text-lg tracking-[0.18em] sm:text-xl sm:tracking-[0.28em]">
            ARCANE
          </Link>
          <nav className="nav-desktop items-center gap-1">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={`rounded-full px-3 py-2 text-sm transition ${
                  pathname === link.href ? "bg-white/10 text-white" : "text-[var(--muted)] hover:text-white"
                }`}
              >
                {link.label}
              </Link>
            ))}
            {user?.role === "admin" ? (
              <Link
                href="/admin"
                className={`rounded-full px-3 py-2 text-sm ${
                  pathname === "/admin" ? "bg-white/10 text-white" : "text-[var(--muted)] hover:text-white"
                }`}
              >
                Admin
              </Link>
            ) : null}
          </nav>
          <div className="flex min-w-0 items-center gap-2">
            {user ? (
              <Link href="/wallet" className="nowrap rounded-full border border-white/10 px-2 py-2 text-xs sm:px-3 sm:text-sm">
                <span className="text-[var(--blue)]">{formatCredits(user.balance)}</span>
                <span className="ml-1 text-[var(--muted)]">CR</span>
              </Link>
            ) : (
              <Link href="/login" className="btn btn-ghost min-h-10 px-3 text-sm">
                Sign in
              </Link>
            )}
            {user ? (
              <Link href="/profile" className="profile-desktop text-sm text-[var(--muted)]">
                {user.displayName}
              </Link>
            ) : null}
            {user ? (
              <button type="button" onClick={logout} className="btn btn-ghost logout-desktop nowrap min-h-10 px-3 text-sm">
                Log out
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-ghost nav-mobile-btn min-h-10 px-3 text-sm"
              onClick={() => setOpen((value) => !value)}
              aria-expanded={open}
              aria-label="Open menu"
            >
              Menu
            </button>
          </div>
        </div>
        {open ? (
          <div className="nav-mobile-panel shell gap-1 pb-3">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="rounded-xl px-3 py-2 text-sm text-[var(--muted)] hover:bg-white/5 hover:text-white"
              >
                {link.label}
              </Link>
            ))}
            <Link href="/profile" onClick={() => setOpen(false)} className="rounded-xl px-3 py-2 text-sm text-[var(--muted)]">
              Profile
            </Link>
            {user?.role === "admin" ? (
              <Link href="/admin" onClick={() => setOpen(false)} className="rounded-xl px-3 py-2 text-sm text-[var(--muted)]">
                Admin
              </Link>
            ) : null}
            {user ? (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  logout();
                }}
                className="rounded-xl px-3 py-2 text-left text-sm text-[var(--muted)]"
              >
                Log out
              </button>
            ) : null}
          </div>
        ) : null}
      </header>
      <main className="shell flex-1 py-6 sm:py-8">
        {!ready && requireAuth ? <p className="text-[var(--muted)]">Loading session…</p> : children}
      </main>
      <footer className="shell py-8 text-center text-xs text-[var(--muted)]">
        ARCANE is a university demonstration. Outcomes use server-side cryptographic randomness and are not a certified RNG.
        Game table layouts are adapted from Offline Casino by Piotrunius, used under the MIT License.
      </footer>
    </div>
  );
}
