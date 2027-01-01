"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { casinoRequest } from "../api";

const CasinoContext = createContext(null);

const defaultSettings = {
  soundEnabled: true,
  soundVolume: 0.5,
  fastMode: false,
  hotkeys: true,
  confirmLargeBets: true,
  winEffectsEnabled: true,
};

export function CasinoProvider({ children }) {
  const [balance, setBalanceState] = useState(0);
  const [history, setHistory] = useState([]);
  const [globalBet, setGlobalBetState] = useState(100);
  const [settings, setSettings] = useState(defaultSettings);
  const [freeCreditsUsed, setFreeCreditsUsed] = useState(0);
  const [dailyBonus, setDailyBonus] = useState({ lastClaimed: 0, streak: 0 });
  const [achievements, setAchievements] = useState({ unlocked: [], claimed: [] });
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [winEffect, setWinEffect] = useState(null);
  const [showLargeBetConfirm, setShowLargeBetConfirm] = useState(null);
  const [showBetUpdateSuggestion, setShowBetUpdateSuggestion] = useState(false);
  const [lastKnownBalance, setLastKnownBalance] = useState(0);

  const applyHistory = useCallback((rounds) => {
    const mapped = (rounds || []).map((round) => {
      const bet = Number(round.bet);
      const win = Number(round.payout);
      return {
        game: round.game,
        bet,
        win,
        profit: win - bet,
        multiplier: Number(round.multiplier || 0),
        timestamp: new Date(round.created_at).getTime(),
      };
    });
    setHistory(mapped);
  }, []);

  const refresh = useCallback(async () => {
    const me = await casinoRequest("/api/me");
    if (!me.user) {
      window.location.href = "/login";
      return;
    }
    setUser(me.user);
    setBalanceState(me.user.balance);
    const data = await casinoRequest("/api/casino");
    applyHistory(data.history);
    if (data.claims) {
      setFreeCreditsUsed(data.claims.free_credits_used || 0);
      setDailyBonus({
        lastClaimed: data.claims.daily_last_claimed ? new Date(data.claims.daily_last_claimed).getTime() : 0,
        streak: data.claims.daily_streak || 0,
      });
      setAchievements({
        unlocked: data.claims.achievements_unlocked || [],
        claimed: data.claims.achievements_claimed || [],
      });
    }
    setReady(true);
  }, [applyHistory]);

  useEffect(() => {
    refresh().catch(() => {
      window.location.href = "/login";
    });
    const saved = localStorage.getItem("arcane_settings");
    if (saved) {
      try {
        setSettings({ ...defaultSettings, ...JSON.parse(saved) });
      } catch {
        /* keep defaults */
      }
    }
  }, [refresh]);

  useEffect(() => {
    localStorage.setItem("arcane_settings", JSON.stringify(settings));
  }, [settings]);

  const syncBalance = useCallback((next) => {
    if (typeof next === "number") setBalanceState(next);
  }, []);

  const placeBet = useCallback(async (amount) => {
    const bet = Math.floor(Number(amount));
    if (bet <= 0 || bet > balance) return false;
    if (settings.confirmLargeBets && bet > balance * 0.5) {
      return new Promise((resolve) => setShowLargeBetConfirm({ amount: bet, resolve }));
    }
    return true;
  }, [balance, settings.confirmLargeBets]);

  const confirmLargeBet = useCallback(() => {
    showLargeBetConfirm?.resolve?.(true);
    setShowLargeBetConfirm(null);
    return true;
  }, [showLargeBetConfirm]);

  const cancelLargeBet = useCallback(() => {
    showLargeBetConfirm?.resolve?.(false);
    setShowLargeBetConfirm(null);
  }, [showLargeBetConfirm]);

  const addWin = useCallback((amount, bet, game, multiplier) => {
    const profit = amount - bet;
    setHistory((prev) => [{ game, bet, win: amount, profit, multiplier, timestamp: Date.now() }, ...prev].slice(0, 50));
    if (settings.winEffectsEnabled && profit > 0) setWinEffect({ profit, multiplier, game });
    refresh().catch(() => undefined);
  }, [refresh, settings.winEffectsEnabled]);

  const value = useMemo(() => ({
    state: {
      balance,
      globalBet,
      history,
      settings,
      freeCreditsUsed,
      dailyBonus,
      achievements,
      adminSettings: { godMode: false, gameSettings: {} },
      user,
      ready,
      lastKnownBalance,
    },
    ready,
    user,
    refresh,
    syncBalance,
    placeBet,
    addWin,
    addLoss: () => undefined,
    addFreeCredits: async () => {
      const data = await casinoRequest("/api/casino/claim", { kind: "free" });
      setBalanceState(data.balance);
      setFreeCreditsUsed(data.freeCreditsUsed);
      return true;
    },
    updateSettings: (next) => setSettings((prev) => ({ ...prev, ...next })),
    setGlobalBet: (amount) => setGlobalBetState(Math.max(1, Math.floor(Number(amount) || 1))),
    claimDailyBonus: async () => {
      const data = await casinoRequest("/api/casino/claim", { kind: "daily" });
      setBalanceState(data.balance);
      setDailyBonus({ lastClaimed: data.lastClaimed, streak: data.streak });
    },
    claimAchievement: async (id) => {
      const data = await casinoRequest("/api/casino/claim", { kind: "achievement", id });
      setBalanceState(data.balance);
      setAchievements((prev) => ({ ...prev, claimed: data.claimed }));
    },
    showLargeBetConfirm,
    confirmLargeBet,
    cancelLargeBet,
    winEffect,
    clearWinEffect: () => setWinEffect(null),
    showBetUpdateSuggestion,
    suggestNewBet: () => {
      setGlobalBetState(Math.max(1, Math.floor(balance * 0.05)));
      setShowBetUpdateSuggestion(false);
      setLastKnownBalance(balance);
    },
    updateLastKnownBalance: () => {
      setLastKnownBalance(balance);
      setShowBetUpdateSuggestion(false);
    },
    exportProgress: () => "",
    importProgress: () => false,
    setBalance: () => undefined,
    updateAdminSettings: () => undefined,
    resetStats: () => undefined,
  }), [
    balance, globalBet, history, settings, freeCreditsUsed, dailyBonus, achievements, user, ready,
    lastKnownBalance, refresh, syncBalance, placeBet, addWin, showLargeBetConfirm, confirmLargeBet,
    cancelLargeBet, winEffect, showBetUpdateSuggestion,
  ]);

  return <CasinoContext.Provider value={value}>{children}</CasinoContext.Provider>;
}

export function useCasino() {
  const context = useContext(CasinoContext);
  if (!context) throw new Error("useCasino must be used within CasinoProvider");
  return context;
}
