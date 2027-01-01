"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { api } from "@/lib/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      router.push("/lobby");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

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
      <div className="notice px-4 py-2 text-center text-xs sm:text-sm">
        Educational simulation, virtual credits only.
      </div>
      <main className="shell flex flex-1 items-center justify-center py-10">
        <form onSubmit={onSubmit} className="panel rise w-full max-w-md p-6 sm:p-8">
          <Link href="/" className="font-[family-name:var(--font-cinzel)] tracking-[0.28em]">
            ARCANE
          </Link>
          <h1 className="mt-6 text-3xl">Sign in</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">Use your demo account or continue as a guest.</p>
          <label className="mt-6 block text-sm text-[var(--muted)]">
            Email
            <input className="field mt-2" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="mt-4 block text-sm text-[var(--muted)]">
            Password
            <input
              className="field mt-2"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          {error ? <p className="mt-3 text-sm text-[var(--bad)]">{error}</p> : null}
          <button type="submit" disabled={busy} className="btn btn-primary mt-6 w-full">
            {busy ? "Signing in…" : "Sign in"}
          </button>
          <button type="button" onClick={guest} disabled={busy} className="btn btn-ghost mt-3 w-full">
            Continue as guest
          </button>
          <p className="mt-4 text-sm text-[var(--muted)]">
            No account?{" "}
            <Link href="/register" className="text-[var(--blue)]">
              Register
            </Link>
          </p>
        </form>
      </main>
    </div>
  );
}
