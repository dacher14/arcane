'use client';

import { useCallback, useState } from 'react';
import { useCasino } from '../context/CasinoContext';
import audio from '../utils/audioEngine';
import { playInstant } from '../api';
import { coinTable } from '../../lib/casino/originals';

export default function CoinsGame() {
  const { state, placeBet, addWin, setGlobalBet, syncBalance } = useCasino();
  const [bet, setBet] = useState(state.globalBet || 10);
  const [busy, setBusy] = useState(false);
  const [faces, setFaces] = useState([0, 0, 0, 0, 0]);
  const [shown, setShown] = useState(0);
  const [result, setResult] = useState(null);
  const table = coinTable();

  const reveal = useCallback(async () => {
    if (busy || bet <= 0 || bet > state.balance) return;
    const confirmed = await placeBet(Math.floor(bet), 'coins');
    if (!confirmed) return;
    setBusy(true);
    setResult(null);
    setShown(0);
    audio.playBet();
    let settled;
    try {
      settled = await playInstant('coins', Math.floor(bet), {});
      syncBalance(settled.balance);
    } catch {
      setBusy(false);
      return;
    }
    setFaces(settled.faces);
    const gap = state.settings.fastMode ? 80 : 180;
    settled.faces.forEach((_, i) => {
      setTimeout(() => {
        setShown(i + 1);
        audio.playReveal();
        if (i === settled.faces.length - 1) {
          setResult(settled);
          addWin(settled.payout, Math.floor(bet), 'coins', settled.multiplier);
          if (settled.payout > 0) audio.playWin();
          else audio.playLose();
          setBusy(false);
        }
      }, gap * (i + 1));
    });
  }, [busy, bet, state.balance, state.settings.fastMode, placeBet, addWin, syncBalance]);

  const handleBetChange = (val) => {
    const v = Math.min(Math.max(1, Math.floor(val)), state.balance);
    setBet(v);
    setGlobalBet(v);
  };

  return (
    <div className="orig-layout">
      <div className="felt orig-stage">
        <div className="coin-row">
          {faces.map((face, i) => (
            <div key={i} className={`rune-coin ${i < shown ? 'shown' : ''} ${face ? 'violet' : 'blue'}`}>
              {i < shown ? (face ? '◆' : '●') : '?'}
            </div>
          ))}
        </div>
        <div className="coin-pays">
          {table.map((mult, n) => <span key={n}>{n} ◆ · {mult}x</span>)}
        </div>
        {result && <div className={`orig-result ${result.payout > 0 ? 'win' : 'lose'}`}>{result.violet} violet · {result.multiplier}x · {result.payout} CR</div>}
      </div>
      <div className="control-panel orig-controls">
        <label>Bet</label>
        <input type="number" value={bet} disabled={busy} onChange={(e) => handleBetChange(Number(e.target.value))} />
        <button className="play-btn" disabled={busy || bet > state.balance} onClick={reveal}>{busy ? 'REVEALING…' : 'REVEAL COINS'}</button>
      </div>
    </div>
  );
}
