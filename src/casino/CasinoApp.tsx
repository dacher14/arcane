"use client";

import {
  ArrowUpDown, Bomb, Building2, Cherry, Coins, Dice5, Dices, Eraser, Files, Flame, Gamepad2, Gem,
  Hash, Home, Info, LayoutGrid, LogOut, Menu, Plus, RectangleVertical, Rocket, Settings, Spade,
  Target, Trophy, Volume2, VolumeX, X, Gift,
} from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { useCasino } from "./context/CasinoContext";
import audio from "./utils/audioEngine";
import AchievementsModal from "./components/AchievementsModal";
import DailyBonusModal from "./components/DailyBonusModal";
import Dashboard from "./components/Dashboard";
import GameInfoModal from "./components/GameInfoModal";
import BalanceCount from "./components/BalanceCount";
import WinEffects from "./components/WinEffects";
import BoxesGame from "./games/BoxesGame";
import CoinsGame from "./games/CoinsGame";
import LumenGame from "./games/LumenGame";
import PlinkoGame from "./games/PlinkoGame";
import BaccaratGame from "./games/BaccaratGame";
import BlackjackGame from "./games/BlackjackGame";
import CoinFlipGame from "./games/CoinFlipGame";
import CrashGame from "./games/CrashGame";
import DiceGame from "./games/DiceGame";
import DragonTigerGame from "./games/DragonTigerGame";
import HiLoGame from "./games/HiLoGame";
import KenoGame from "./games/KenoGame";
import LimboGame from "./games/LimboGame";
import MinesGame from "./games/MinesGame";
import ScratchCardsGame from "./games/ScratchCardsGame";
import SicboGame from "./games/SicboGame";
import SlotsGame from "./games/SlotsGame";
import ThreeCardPokerGame from "./games/ThreeCardPokerGame";
import TicTacToeGame from "./games/TicTacToeGame";
import TowerGame from "./games/TowerGame";
import VideoPokerGame from "./games/VideoPokerGame";
import WarGame from "./games/WarGame";

const GAMES = [
  { id: "dashboard", name: "Dashboard", icon: Home, component: Dashboard, color: "#38bdf8" },
  { id: "plinko", name: "Plinko", icon: Gem, component: PlinkoGame, color: "#f0abfc" },
  { id: "lumen", name: "Lumen Run", icon: Rocket, component: LumenGame, color: "#38bdf8" },
  { id: "boxes", name: "Arcane Boxes", icon: LayoutGrid, component: BoxesGame, color: "#a78bfa" },
  { id: "coins", name: "Rune Coins", icon: Coins, component: CoinsGame, color: "#c4b5fd" },
  { id: "dice", name: "Dice", icon: Dices, component: DiceGame, color: "#a78bfa" },
  { id: "mines", name: "Mines", icon: Bomb, component: MinesGame, color: "#38bdf8" },
  { id: "crash", name: "Crash", icon: Rocket, component: CrashGame, color: "#c4b5fd" },
  { id: "scratchcards", name: "Scratch Cards", icon: Eraser, component: ScratchCardsGame, color: "#38bdf8" },
  { id: "limbo", name: "Limbo", icon: Target, component: LimboGame, color: "#a78bfa" },
  { id: "coinflip", name: "Coin Flip", icon: Coins, component: CoinFlipGame, color: "#38bdf8" },
  { id: "tower", name: "Tower", icon: Building2, component: TowerGame, color: "#a78bfa" },
  { id: "keno", name: "Keno", icon: LayoutGrid, component: KenoGame, color: "#38bdf8" },
  { id: "blackjack", name: "Blackjack", icon: Spade, component: BlackjackGame, color: "#c4b5fd" },
  { id: "slots", name: "Slots", icon: Cherry, component: SlotsGame, color: "#38bdf8" },
  { id: "war", name: "War", icon: RectangleVertical, component: WarGame, color: "#a78bfa" },
  { id: "hilo", name: "HiLo", icon: ArrowUpDown, component: HiLoGame, color: "#38bdf8" },
  { id: "baccarat", name: "Baccarat", icon: Gem, component: BaccaratGame, color: "#a78bfa" },
  { id: "dragontiger", name: "Dragon Tiger", icon: Flame, component: DragonTigerGame, color: "#38bdf8" },
  { id: "videopoker", name: "Video Poker", icon: Gamepad2, component: VideoPokerGame, color: "#c4b5fd" },
  { id: "tictactoe", name: "Tic Tac Toe", icon: Hash, component: TicTacToeGame, color: "#38bdf8" },
  { id: "sicbo", name: "Sicbo", icon: Dice5, component: SicboGame, color: "#a78bfa" },
  { id: "threecardpoker", name: "3 Card Poker", icon: Files, component: ThreeCardPokerGame, color: "#38bdf8" },
];

export default function CasinoApp() {
  const casino = useCasino() as any;
  const { state, addFreeCredits, updateSettings, winEffect, clearWinEffect, showLargeBetConfirm, confirmLargeBet, cancelLargeBet } = casino;
  const [activeGame, setActiveGame] = useState("dashboard");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showGameInfo, setShowGameInfo] = useState<string | null>(null);
  const [showAchievements, setShowAchievements] = useState(false);
  const [showDailyBonus, setShowDailyBonus] = useState(false);

  const ActiveGameComponent = GAMES.find((game) => game.id === activeGame)?.component || Dashboard;
  const activeGameData = GAMES.find((game) => game.id === activeGame);

  useEffect(() => {
    audio.setEnabled(state.settings.soundEnabled);
    audio.setVolume(state.settings.soundVolume);
  }, [state.settings.soundEnabled, state.settings.soundVolume]);

  useEffect(() => {
    const unlock = () => audio.unlock();
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  useEffect(() => {
    setSidebarOpen(window.innerWidth >= 1024);
  }, []);

  const handleGameChange = (gameId: string) => {
    audio.playClick();
    setActiveGame(gameId);
    if (window.innerWidth < 1024) setSidebarOpen(false);
  };

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    window.location.href = "/";
  }

  if (!state.ready) {
    return <div className="min-h-screen bg-black text-white flex items-center justify-center">Loading ARCANE…</div>;
  }

  return (
    <div className="casino-shell min-h-screen flex text-white">
      <aside className={`fixed lg:static inset-y-0 left-0 z-50 w-64 bg-[#08080f]/95 border-r border-violet-400/15 transform transition-transform duration-300 ${sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0 lg:w-20"}`}>
        <div className="h-full flex flex-col">
          <div className="p-4 border-b border-white/5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-sky-500 flex items-center justify-center">
                <span className="text-white font-black text-lg">A</span>
              </div>
              {sidebarOpen && (
                <div>
                  <h1 className="brand-mark font-bold text-white tracking-[0.2em]">ARCANE</h1>
                  <p className="text-xs text-gray-500">Virtual credits only</p>
                </div>
              )}
            </div>
          </div>
          <nav className="flex-1 overflow-y-auto py-4 px-2">
            <div className="space-y-1">
              {GAMES.map((game) => (
                <button
                  key={game.id}
                  onClick={() => handleGameChange(game.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-200 ${activeGame === game.id ? "bg-gradient-to-r from-violet-500/20 to-transparent border-l-2" : "hover:bg-white/5"}`}
                  style={{ borderColor: activeGame === game.id ? game.color : "transparent", color: activeGame === game.id ? game.color : "#888" }}
                >
                  <game.icon size={20} />
                  {sidebarOpen && <span className={`font-medium text-sm ${activeGame === game.id ? "text-white" : ""}`}>{game.name}</span>}
                </button>
              ))}
            </div>
          </nav>
        </div>
      </aside>

      <main className="flex-1 flex flex-col min-h-screen min-w-0">
        <header className="sticky top-0 z-40 bg-[#08080f]/80 backdrop-blur-xl border-b border-violet-400/10">
          <div className="flex items-center justify-between px-4 py-3 gap-3 flex-wrap">
            <div className="flex items-center gap-4">
              <button onClick={() => setSidebarOpen(!sidebarOpen)} className="menu-toggle icon-btn">
                {sidebarOpen ? <X size={20} /> : <Menu size={20} />}
              </button>
              <h2 className="font-bold text-xl text-white">{activeGameData?.name}</h2>
            </div>
            <div className="flex items-center gap-2 flex-wrap justify-end">
              <div className="wallet-pill">
                <img src="/art/chips/chipBlueWhite.png" alt="" />
                <strong className="text-white"><BalanceCount value={Math.floor(state.balance)} /></strong>
                <span className="text-sky-300 text-xs">CR</span>
              </div>
              {state.balance <= 10 && (state.freeCreditsUsed || 0) < 3 && (
                <button onClick={() => addFreeCredits()} className="play-btn px-3 py-2 rounded-xl font-semibold">
                  <Plus size={16} />
                </button>
              )}
              {activeGame !== "dashboard" && (
                <button onClick={() => setShowGameInfo(activeGame)} className="icon-btn" title="Game Info">
                  <Info size={20} />
                </button>
              )}
              <button onClick={() => setShowDailyBonus(true)} className="icon-btn" title="Daily Bonus">
                <Gift size={20} />
              </button>
              <button onClick={() => setShowAchievements(true)} className="icon-btn" title="Achievements">
                <Trophy size={20} />
              </button>
              <button onClick={() => setShowSettings(true)} className="icon-btn" title="Settings">
                <Settings size={20} />
              </button>
              {state.user?.role === "admin" && (
                <a href="/admin" className="px-3 py-2 rounded-xl bg-white/5 text-sm text-violet-200">Admin</a>
              )}
              <button
                onClick={() => updateSettings({ soundEnabled: !state.settings.soundEnabled })}
                className={`icon-btn ${state.settings.soundEnabled ? "text-violet-300" : "text-gray-500"}`}
              >
                {state.settings.soundEnabled ? <Volume2 size={20} /> : <VolumeX size={20} />}
              </button>
              <button onClick={logout} className="icon-btn" title="Log out">
                <LogOut size={18} />
              </button>
            </div>
          </div>
        </header>
        <div className="px-4 py-2 text-center text-xs text-violet-100/80 bg-violet-950/40">
          Educational simulation, virtual credits only. No deposits, withdrawals, or cash value.
        </div>
        <div className={`flex-1 p-4 lg:p-6 ${activeGame === "dashboard" ? "overflow-auto" : "overflow-auto"}`}>
          <AnimatePresence mode="wait">
            <motion.div
              key={activeGame}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18 }}
            >
              <ActiveGameComponent onSelectGame={handleGameChange} />
            </motion.div>
          </AnimatePresence>
        </div>
        <footer className="px-4 py-4 text-center text-xs text-gray-500">
          ARCANE is a university demonstration. Game designs from Offline Casino by Piotrunius (MIT). Card, chip, and dice art by Kenney (CC0).
        </footer>
      </main>

      {sidebarOpen && <div className="lg:hidden fixed inset-0 bg-black/60 z-40" onClick={() => setSidebarOpen(false)} />}
      <WinEffects win={winEffect} onComplete={clearWinEffect} enabled={state.settings.winEffectsEnabled} />
      {showAchievements && <AchievementsModal onClose={() => setShowAchievements(false)} />}
      {showDailyBonus && <DailyBonusModal onClose={() => setShowDailyBonus(false)} />}
      {showGameInfo && <GameInfoModal gameId={showGameInfo} onClose={() => setShowGameInfo(null)} />}
      {showLargeBetConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/80" onClick={cancelLargeBet} />
          <div className="relative bg-[#101018] border border-violet-400/40 rounded-2xl p-6 w-full max-w-sm">
            <h3 className="text-xl font-bold text-white mb-2">Large Bet Warning</h3>
            <p className="text-gray-400 mb-4">You are about to bet {showLargeBetConfirm.amount} DEMO CREDITS.</p>
            <div className="flex gap-3">
              <button onClick={cancelLargeBet} className="flex-1 py-3 rounded-xl bg-gray-700 text-white font-bold">Cancel</button>
              <button onClick={confirmLargeBet} className="flex-1 py-3 rounded-xl bg-violet-500 text-white font-bold">Confirm Bet</button>
            </div>
          </div>
        </div>
      )}
      {showSettings && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/80" onClick={() => setShowSettings(false)} />
          <div className="relative bg-[#101018] border border-white/10 rounded-2xl p-6 w-full max-w-md">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-xl font-bold text-white">Settings</h3>
              <button onClick={() => setShowSettings(false)} className="text-gray-400"><X size={20} /></button>
            </div>
            <label className="flex items-center justify-between text-gray-300 mb-4">
              Sound effects
              <input type="checkbox" checked={state.settings.soundEnabled} onChange={(e) => updateSettings({ soundEnabled: e.target.checked })} />
            </label>
            <label className="block text-gray-300 mb-4">
              <span className="flex items-center justify-between mb-2">Volume <span>{Math.round((state.settings.soundVolume ?? 0.5) * 100)}</span></span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={state.settings.soundVolume ?? 0.5}
                onChange={(e) => updateSettings({ soundVolume: Number(e.target.value), soundEnabled: Number(e.target.value) > 0 })}
                className="w-full accent-violet-400"
              />
            </label>
            <label className="flex items-center justify-between text-gray-300 mb-4">
              Fast mode
              <input type="checkbox" checked={state.settings.fastMode} onChange={(e) => updateSettings({ fastMode: e.target.checked })} />
            </label>
            <label className="flex items-center justify-between text-gray-300 mb-4">
              Win effects
              <input type="checkbox" checked={state.settings.winEffectsEnabled} onChange={(e) => updateSettings({ winEffectsEnabled: e.target.checked })} />
            </label>
            <a href="/wallet" className="block text-sky-300 text-sm">Demo wallet</a>
            <a href="/history" className="block text-sky-300 text-sm mt-2">Game history</a>
          </div>
        </div>
      )}
    </div>
  );
}
