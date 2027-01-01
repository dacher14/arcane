'use client';

import { useCallback, useState } from 'react';
import { useCasino } from '../context/CasinoContext';
import audio from '../utils/audioEngine';
import { playInstant } from '../api';
import { boxesMultiplier } from '../../lib/casino/originals';

export default function BoxesGame() {
  const { state, placeBet, addWin, setGlobalBet, syncBalance } = useCasino();
  const [bet, setBet] = useState(state.globalBet || 10);
  const [count, setCount] = useState(3);
  const [busy, setBusy] = useState(false);
  const [reveal, setReveal] = useState(null);

  const pick = useCallback(async (index) => {
    if (busy || bet <= 0 || bet > state.balance) return;
    const confirmed = await placeBet(Math.floor(bet), 'boxes');
    if (!confirmed) return;
    setBusy(true);
    setReveal(null);
    audio.playBet();
    try {
      const settled = await playInstant('boxes', Math.floor(bet), { count, pick: index });
      syncBalance(settled.balance);
      setTimeout(() => {
        audio.playReveal();
        setReveal(settled);
        addWin(settled.payout, Math.floor(bet), 'boxes', settled.multiplier);
        if (settled.won) audio.playWin();
        else audio.playLose();
        setBusy(false);
      }, state.settings.fastMode ? 250 : 550);
    } catch {
      setBusy(false);
    }
  }, [busy, bet, state.balance, state.settings.fastMode, count, placeBet, addWin, syncBalance]);

  const handleBetChange = (val) => {
    const v = Math.min(Math.max(1, Math.floor(val)), state.balance);
    setBet(v);
    setGlobalBet(v);
  };

  return (
    <div className="orig-layout">
      <div className="felt orig-stage">
        <p className="orig-lead">One box holds {boxesMultiplier(count).toFixed(2)}x. Pick one.</p>
        <div className="box-row">
          {Array.from({ length: count }, (_, i) => {
            const open = reveal != null;
            const prize = open && reveal.prize === i;
            const chosen = open && reveal.pick === i;
            return (
              <button key={i} className={`relic-box ${open ? 'open' : ''} ${prize ? 'prize' : ''} ${chosen ? 'chosen' : ''}`} disabled={busy} onClick={() => pick(i)}>
                {open ? (prize ? '✦' : '·') : '?'}
              </button>
            );
          })}
        </div>
        {reveal && <div className={`orig-result ${reveal.won ? 'win' : 'lose'}`}>{reveal.won ? `Found it · ${reveal.payout} CR` : 'Empty box'}</div>}
      </div>
      <div className="control-panel orig-controls">
        <div className="orig-row">
          {[3, 4, 5].map((n) => (
            <button key={n} disabled={busy} className={count === n ? 'chip-on' : 'chip-off'} onClick={() => { setCount(n); setReveal(null); }}>{n} boxes</button>
          ))}
        </div>
        <label>Bet</label>
        <input type="number" value={bet} disabled={busy} onChange={(e) => handleBetChange(Number(e.target.value))} />
      </div>
    </div>
  );
}
