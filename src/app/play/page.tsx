"use client";

import CasinoApp from "@/casino/CasinoApp";
import { CasinoProvider } from "@/casino/context/CasinoContext";
import "@/casino/casino.css";

export default function PlayPage() {
  return (
    <CasinoProvider>
      <CasinoApp />
    </CasinoProvider>
  );
}
