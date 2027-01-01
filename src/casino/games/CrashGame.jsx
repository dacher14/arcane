'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useCasino } from '../context/CasinoContext';
import audio from '../utils/audioEngine';
import { casinoRequest, playRound } from '../api';

export default function CrashGame() {
  const { state, placeBet, addWin, setGlobalBet, syncBalance } = useCasino();
  const [bet, setBet] = useState(state.globalBet || 10);
  const [autoCashout, setAutoCashout] = useState(2);
  const [playing, setPlaying] = useState(false);
  const [betPlaced, setBetPlaced] = useState(false);
  const [crashed, setCrashed] = useState(false);
  const [currentMult, setCurrentMult] = useState(1);
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [graphPoints, setGraphPoints] = useState([]);
  const animRef = useRef(null);
  const crashPointRef = useRef(1);
  const canvasRef = useRef(null);
  const rocketImgRef = useRef(null);
  const [rocketReady, setRocketReady] = useState(false);
  const autoCashoutRef = useRef(autoCashout);
  const betRef = useRef(bet);
  const betPlacedRef = useRef(false);

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      rocketImgRef.current = img;
      setRocketReady(true);
    };
    img.src = "/art/icons/rocket.svg";
  }, []);

  // Keep refs in sync
  useEffect(() => { autoCashoutRef.current = autoCashout; }, [autoCashout]);
  useEffect(() => { betRef.current = bet; }, [bet]);

  // Admin settings
  const crashCheats = state.adminSettings?.gameSettings?.crash || {};

  // Generate crash point with house edge ~3%
  const generateCrashPoint = () => {
    // Admin cheat: force high crash point
    if (crashCheats.forceWin || state.adminSettings?.godMode) {
      return 10 + Math.random() * 90; // Always 10x-100x
    }

    const e = 0.97; // 3% house edge
    const r = Math.random();
    if (r < 0.01) return 1.00; // 1% instant crash
    return Math.max(1.00, e / (1 - r));
  };

  const startRound = useCallback(async () => {
    if (playing || bet <= 0 || bet > state.balance) return;

    const confirmed = await placeBet(bet, 'crash');
    if (!confirmed) return;

    setBetPlaced(true);
    betPlacedRef.current = true;
    setPlaying(true);
    setCrashed(false);
    setResult(null);
    setCurrentMult(1);
    setGraphPoints([{ x: 0, y: 1 }]);
    audio.playBet();

    let started;
    try {
      started = await playRound('crash', 'start', { bet: Math.floor(bet), params: { fastMode: state.settings.fastMode } });
      syncBalance(started.balance);
    } catch {
      setPlaying(false);
      setBetPlaced(false);
      betPlacedRef.current = false;
      return;
    }

    if (started.status === 'crashed') {
      setCrashed(true);
      setPlaying(false);
      setBetPlaced(false);
      betPlacedRef.current = false;
      setCurrentMult(started.crashPoint || 1);
      setResult({ crashed: true, mult: started.crashPoint || 1, won: false, profit: -bet });
      addWin(0, bet, 'crash', 0);
      audio.playCrash();
      return;
    }

    const startTime = Date.now();
    const speed = state.settings.fastMode ? 0.15 : 0.08;
    let polling = false;

    const finishCrash = (point) => {
      setCrashed(true);
      setPlaying(false);
      setBetPlaced(false);
      betPlacedRef.current = false;
      setCurrentMult(point);
      setResult({ crashed: true, mult: point, won: false, profit: -betRef.current });
      setHistory(h => [{ mult: point, won: false }, ...h.slice(0, 3)]);
      addWin(0, betRef.current, 'crash', 0);
      audio.playCrash();
    };

    const animate = () => {
      const elapsed = (Date.now() - startTime) / 1000;
      const mult = Math.pow(Math.E, speed * elapsed);
      setGraphPoints(prev => [...prev, { x: elapsed, y: mult }]);
      setCurrentMult(mult);

      if (!polling) {
        polling = true;
        casinoRequest('/api/casino?game=crash').then((live) => {
          polling = false;
          if (!betPlacedRef.current) return;
          if (live.status === 'crashed') {
            cancelAnimationFrame(animRef.current);
            syncBalance(live.balance);
            finishCrash(live.crashPoint || mult);
          }
        }).catch(() => { polling = false; });
      }

      if (autoCashoutRef.current > 0 && mult >= autoCashoutRef.current && betPlacedRef.current) {
        doCashout(mult);
      } else if (betPlacedRef.current) {
        animRef.current = requestAnimationFrame(animate);
      }
    };

    animRef.current = requestAnimationFrame(animate);
  }, [playing, bet, state.balance, state.settings.fastMode, placeBet, addWin, syncBalance]);

  const doCashout = useCallback(async (mult = currentMult) => {
    if (!playing || crashed || !betPlaced) return;
    betPlacedRef.current = false;
    cancelAnimationFrame(animRef.current);
    try {
      const settled = await playRound('crash', 'cashout');
      syncBalance(settled.balance);
      setPlaying(false);
      setBetPlaced(false);
      if (settled.status === 'crashed') {
        setCrashed(true);
        setCurrentMult(settled.crashPoint || mult);
        setResult({ crashed: true, mult: settled.crashPoint || mult, won: false, profit: -bet });
        addWin(0, bet, 'crash', 0);
        audio.playCrash();
        return;
      }
      setCurrentMult(settled.multiplier || mult);
      setResult({ crashed: false, mult: settled.multiplier || mult, won: true, profit: settled.payout - bet });
      setHistory(h => [{ mult: settled.multiplier || mult, won: true }, ...h.slice(0, 3)]);
      addWin(settled.payout, bet, 'crash', settled.multiplier || mult);
      audio.playCashout();
    } catch {
      betPlacedRef.current = true;
    }
  }, [playing, crashed, betPlaced, currentMult, bet, addWin, syncBalance]);

  const handleBetChange = (val) => {
    const v = Math.min(Math.max(1, val), state.balance);
    setBet(v);
    setGlobalBet(v);
  };

  // Draw graph
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    const width = canvas.width;
    const height = canvas.height;

    ctx.clearRect(0, 0, width, height);

    // Background grid
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 1;
    for (let i = 0; i < 5; i++) {
      const y = height - (height * i / 4);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    if (graphPoints.length < 2) return;

    const maxMult = Math.max(5, currentMult * 1.2);
    const maxTime = Math.max(10, graphPoints[graphPoints.length - 1]?.x || 10);

    // Draw line
    ctx.beginPath();
    ctx.strokeStyle = crashed ? '#fb7185' : '#38bdf8';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    graphPoints.forEach((point, i) => {
      const x = (point.x / maxTime) * width;
      const y = height - ((point.y - 1) / (maxMult - 1)) * height;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Fill under line
    ctx.lineTo((graphPoints[graphPoints.length - 1].x / maxTime) * width, height);
    ctx.lineTo(0, height);
    ctx.closePath();
    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, crashed ? 'rgba(251, 113, 133, 0.35)' : 'rgba(139, 92, 246, 0.35)');
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = gradient;
    ctx.fill();

    const rocket = rocketImgRef.current;
    if (rocket && graphPoints.length > 0) {
      const point = graphPoints[graphPoints.length - 1];
      const prev = graphPoints[Math.max(0, graphPoints.length - 6)];
      const x = (point.x / maxTime) * width;
      const y = height - ((point.y - 1) / (maxMult - 1)) * height;
      const px = (prev.x / maxTime) * width;
      const py = height - ((prev.y - 1) / (maxMult - 1)) * height;
      const angle = Math.atan2(y - py, x - px || 1);
      ctx.save();
      ctx.translate(Math.min(width - 18, Math.max(18, x)), Math.min(height - 22, Math.max(22, y)));
      ctx.rotate(angle + Math.PI / 2);
      if (crashed) ctx.globalAlpha = 0.85;
      ctx.drawImage(rocket, -16, -28, 32, 44);
      ctx.restore();
    }
  }, [graphPoints, crashed, currentMult, rocketReady]);

  return (
    <div className="h-full flex gap-4">
      {/* Game Area - LEFT */}
      <div className="felt flex-1 rounded-2xl p-6 flex flex-col items-center justify-center relative">
        {/* Multiplier Display */}
        {!playing && graphPoints.length === 0 ? (
          <div className="flex flex-col items-center justify-center opacity-40 mb-8">
            <div className="text-7xl font-black text-gray-700 mb-2">??.??x</div>
            <div className="text-gray-600 uppercase text-sm font-bold">Waiting for bet...</div>
            <img src="/art/icons/rocket.svg" alt="" className="w-16 h-16 mt-4 opacity-80" />
            <div className="text-gray-700 text-xs mt-1">Place bet to start the rocket</div>
          </div>
        ) : (
          <div className={`text-8xl font-black mb-6 transition-all ${
            crashed ? 'text-red-500 animate-pulse' :
            currentMult >= 5 ? 'text-yellow-400' :
            currentMult >= 2 ? 'text-green-400' : 'text-cyan-400'
          }`}>
            {currentMult.toFixed(2)}x
          </div>
        )}

        {/* Graph */}
        <div className="crash-stage w-full max-w-lg h-48 bg-black/40 rounded-xl overflow-hidden border border-violet-400/20 shadow-2xl relative">
          <canvas
            ref={canvasRef}
            width={500}
            height={200}
            className="w-full h-full"
          />
        </div>


        {/* Result */}
        {result && (
          <div className={`mt-6 text-center py-5 px-10 rounded-2xl shadow-2xl ${
            result.won
              ? 'bg-gradient-to-r from-green-900/80 to-emerald-900/80 border-2 border-green-500/50'
              : 'bg-gradient-to-r from-red-900/80 to-rose-900/80 border-2 border-red-500/50'
          }`}>
            <span className={`text-3xl font-black ${result.won ? 'text-green-400' : 'text-red-400'}`}>
              {result.won
                ? `CASHED OUT! ${result.mult.toFixed(2)}x`
                : `CRASHED @ ${result.mult.toFixed(2)}x`}
            </span>
            <div className={`text-xl font-bold mt-2 ${result.won ? 'text-green-300' : 'text-red-300'}`}>
              {result.won ? `+$${result.profit.toFixed(2)}` : `-$${Math.abs(result.profit).toFixed(2)}`}
            </div>
          </div>
        )}

        {/* History */}
        {history.length > 0 && (
          <div className="absolute bottom-4 left-4 flex gap-2 flex-wrap max-w-md">
            {history.map((h, i) => (
              <div key={i} className={`px-4 py-2 rounded-lg text-sm font-bold shadow-lg ${
                h.won ? 'bg-green-900/70 text-green-300 border border-green-500/30' :
                h.mult < 1.5 ? 'bg-red-900/70 text-red-300 border border-red-500/30' :
                h.mult < 2 ? 'bg-orange-900/70 text-orange-300 border border-orange-500/30' :
                'bg-gray-800/70 text-gray-300 border border-gray-600/30'
              }`}>
                {h.won && '✓ '}{h.mult.toFixed(2)}x
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Controls - RIGHT */}
      <div className="w-96 flex flex-col gap-3">
        <div className="control-panel rounded-3xl p-6 flex-1 flex flex-col gap-4">
          {/* Auto Cashout */}
          <div>
            <label className="text-xs text-gray-500 uppercase font-bold">
              Auto Cashout: {autoCashout > 0 ? `${autoCashout.toFixed(2)}x` : 'OFF'}
            </label>
            <input
              type="range"
              min={0}
              max={10}
              step={0.1}
              value={autoCashout}
              onChange={(e) => !playing && setAutoCashout(Number(e.target.value))}
              disabled={playing}
              className="w-full mt-2 accent-cyan-500"
            />
            <div className="grid grid-cols-5 gap-1 mt-2">
              {[0, 1.5, 2, 3, 5].map(v => (
                <button
                  key={v}
                  onClick={() => !playing && setAutoCashout(v)}
                  disabled={playing}
                  className={`py-2 rounded-lg text-xs font-bold ${
                    autoCashout === v ? 'bg-cyan-600 text-white' : 'bg-gray-800 text-gray-400'
                  }`}
                >
                  {v === 0 ? 'OFF' : `${v}x`}
                </button>
              ))}
            </div>
          </div>

          {/* Bet */}
          <div>
            <label className="text-xs text-gray-500 uppercase font-bold">Bet Amount</label>
            <div className="relative mt-2">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 text-lg">$</span>
              <input
                type="number"
                value={bet}
                onChange={(e) => handleBetChange(Number(e.target.value))}
                disabled={playing}
                className="w-full bg-black/50 border border-white/10 rounded-xl py-3 pl-9 pr-3 text-white text-lg font-bold"
              />
            </div>
            <div className="grid grid-cols-4 gap-2 mt-2">
              <button onClick={() => handleBetChange(1)} disabled={playing} className="btn-secondary py-2 text-xs font-bold rounded-lg">MIN</button>
              <button onClick={() => handleBetChange(bet / 2)} disabled={playing} className="btn-secondary py-2 text-xs font-bold rounded-lg">½</button>
              <button onClick={() => handleBetChange(bet * 2)} disabled={playing} className="btn-secondary py-2 text-xs font-bold rounded-lg">2x</button>
              <button onClick={() => handleBetChange(state.balance)} disabled={playing} className="btn-secondary py-2 text-xs font-bold rounded-lg">MAX</button>
            </div>
          </div>

          {/* Info */}
          <div className="bg-black/40 rounded-xl p-3 space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Current Value</span>
              <span className="text-green-400 font-bold">${(bet * currentMult).toFixed(2)}</span>
            </div>
            {autoCashout > 0 && (
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Auto @ {autoCashout}x</span>
                <span className="text-cyan-400 font-bold">${(bet * autoCashout).toFixed(2)}</span>
              </div>
            )}
          </div>

          {/* Play/Cashout Button */}
          <div className="mt-auto">
            {playing && betPlaced ? (
              <button
                onClick={() => doCashout()}
                className="cash-btn w-full py-4 rounded-xl font-black text-xl animate-pulse"
              >
                CASHOUT ${(bet * currentMult).toFixed(2)}
              </button>
            ) : (
              <button
                onClick={startRound}
                disabled={playing || bet <= 0 || bet > state.balance}
                className="play-btn w-full py-5 rounded-2xl font-black text-lg disabled:opacity-50"
              >
                START
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
