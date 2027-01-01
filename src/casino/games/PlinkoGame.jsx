'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useCasino } from '../context/CasinoContext';
import audio from '../utils/audioEngine';
import { playInstant } from '../api';
import { plinkoTable } from '../../lib/casino/originals';

export default function PlinkoGame() {
  const { state, placeBet, addWin, setGlobalBet, syncBalance } = useCasino();
  const [bet, setBet] = useState(state.globalBet || 10);
  const [rows, setRows] = useState(12);
  const [risk, setRisk] = useState('medium');
  const [dropping, setDropping] = useState(false);
  const [result, setResult] = useState(null);
  const canvasRef = useRef(null);
  const table = plinkoTable(rows, risk);

  const draw = useCallback((path, progress, slot) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    const top = 18;
    const bottom = h - 42;
    const rowH = (bottom - top) / rows;
    for (let r = 0; r < rows; r += 1) {
      const count = r + 3;
      for (let c = 0; c < count; c += 1) {
        const x = w / 2 + (c - (count - 1) / 2) * (w / (rows + 4));
        const y = top + r * rowH;
        ctx.beginPath();
        ctx.fillStyle = '#c4b5fd';
        ctx.arc(x, y, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const slotW = w / (rows + 1);
    table.forEach((mult, i) => {
      const x = i * slotW;
      ctx.fillStyle = i === slot ? '#38bdf8' : '#1e1b4b';
      ctx.fillRect(x + 2, h - 34, slotW - 4, 26);
      ctx.fillStyle = i === slot ? '#041018' : '#e9d5ff';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${mult}x`, x + slotW / 2, h - 16);
    });
    if (path) {
      const step = Math.min(rows, progress);
      const rights = path.slice(0, Math.floor(step)).reduce((s, b) => s + b, 0);
      const frac = step - Math.floor(step);
      const x = w / 2 + (rights - Math.floor(step) / 2) * (w / (rows + 4)) + (path[Math.floor(step)] ? 1 : -1) * frac * (w / (rows + 4)) * 0.5;
      const y = top + step * rowH;
      ctx.beginPath();
      ctx.fillStyle = '#f0abfc';
      ctx.arc(x, Math.min(y, bottom), 8, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [rows, table]);

  useEffect(() => { draw(null, 0, -1); }, [draw]);

  const drop = useCallback(async () => {
    if (dropping || bet <= 0 || bet > state.balance) return;
    const confirmed = await placeBet(Math.floor(bet), 'plinko');
    if (!confirmed) return;
    setDropping(true);
    setResult(null);
    audio.playBet();
    let settled;
    try {
      settled = await playInstant('plinko', Math.floor(bet), { rows, risk });
      syncBalance(settled.balance);
    } catch {
      setDropping(false);
      return;
    }
    const path = settled.path;
    const start = performance.now();
    const duration = state.settings.fastMode ? 700 : 1400;
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      draw(path, t * rows, t === 1 ? settled.slot : -1);
      if (t < 1) requestAnimationFrame(tick);
      else {
        const won = settled.payout > 0 && settled.multiplier >= 1;
        setResult({ mult: settled.multiplier, payout: settled.payout, won });
        addWin(settled.payout, Math.floor(bet), 'plinko', settled.multiplier);
        if (settled.multiplier >= 1) audio.playWin();
        else audio.playLose();
        setDropping(false);
      }
    };
    requestAnimationFrame(tick);
  }, [dropping, bet, state.balance, state.settings.fastMode, rows, risk, placeBet, addWin, syncBalance, draw]);

  const handleBetChange = (val) => {
    const v = Math.min(Math.max(1, Math.floor(val)), state.balance);
    setBet(v);
    setGlobalBet(v);
  };

  return (
    <div className="orig-layout">
      <div className="felt orig-stage">
        <canvas ref={canvasRef} width={420} height={460} className="plinko-canvas" />
        {result && (
          <div className={`orig-result ${result.won ? 'win' : 'lose'}`}>
            {result.mult.toFixed(2)}x · {result.payout} CR
          </div>
        )}
      </div>
      <div className="control-panel orig-controls">
        <label>Rows: {rows}</label>
        <input type="range" min={8} max={16} value={rows} disabled={dropping} onChange={(e) => setRows(Number(e.target.value))} />
        <div className="orig-row">
          {['low', 'medium', 'high'].map((level) => (
            <button key={level} disabled={dropping} className={risk === level ? 'chip-on' : 'chip-off'} onClick={() => setRisk(level)}>{level}</button>
          ))}
        </div>
        <label>Bet</label>
        <input type="number" value={bet} disabled={dropping} onChange={(e) => handleBetChange(Number(e.target.value))} />
        <button className="play-btn" disabled={dropping || bet > state.balance} onClick={drop}>{dropping ? 'DROPPING…' : 'DROP'}</button>
      </div>
    </div>
  );
}
