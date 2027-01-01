'use client';

import { useCallback, useState } from 'react';
import { useCasino } from '../context/CasinoContext';
import audio from '../utils/audioEngine';
import { playRound } from '../api';

const LEVELS = ['easy', 'medium', 'hard', 'extreme'];

export default function LumenGame() {
  const { state, placeBet, addWin, setGlobalBet, syncBalance } = useCasino();
  const [bet, setBet] = useState(state.globalBet || 10);
  const [difficulty, setDifficulty] = useState('medium');
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [steps, setSteps] = useState(0);
  const [lanes, setLanes] = useState(12);
  const [mult, setMult] = useState(1);
  const [nextMult, setNextMult] = useState(1);
  const [result, setResult] = useState(null);

  const start = useCallback(async () => {
    if (playing || bet <= 0 || bet > state.balance) return;
    const confirmed = await placeBet(Math.floor(bet), 'lumen');
    if (!confirmed) return;
    try {
      const started = await playRound('lumen', 'start', { bet: Math.floor(bet), params: { difficulty } });
      syncBalance(started.balance);
      setPlaying(true);
      setSteps(0);
      setLanes(started.lanes);
      setMult(1);
      setNextMult(started.nextMultiplier);
      setResult(null);
      audio.playBet();
    } catch {
      /* stay idle */
    }
  }, [playing, bet, state.balance, difficulty, placeBet, syncBalance]);

  const step = useCallback(async () => {
    if (!playing || busy) return;
    setBusy(true);
    try {
      const settled = await playRound('lumen', 'step');
      syncBalance(settled.balance);
      if (settled.status === 'lost') {
        setPlaying(false);
        setResult({ won: false, mult: 0, payout: 0 });
        addWin(0, Math.floor(bet), 'lumen', 0);
        audio.playLose();
      } else if (settled.status === 'won') {
        setSteps(settled.steps);
        setMult(settled.multiplier);
        setPlaying(false);
        setResult({ won: true, mult: settled.multiplier, payout: settled.payout });
        addWin(settled.payout, Math.floor(bet), 'lumen', settled.multiplier);
        audio.playWin();
      } else {
        setSteps(settled.steps);
        setMult(settled.multiplier);
        setNextMult(settled.nextMultiplier);
        audio.playReveal();
      }
    } catch {
      /* keep the run open */
    }
    setBusy(false);
  }, [playing, busy, bet, addWin, syncBalance]);

  const cashout = useCallback(async () => {
    if (!playing || steps < 1 || busy) return;
    setBusy(true);
    try {
      const settled = await playRound('lumen', 'cashout');
      syncBalance(settled.balance);
      setPlaying(false);
      setResult({ won: true, mult: settled.multiplier, payout: settled.payout });
      addWin(settled.payout, Math.floor(bet), 'lumen', settled.multiplier);
      audio.playCashout();
    } catch {
      /* keep the run open */
    }
    setBusy(false);
  }, [playing, steps, busy, bet, addWin, syncBalance]);

  const handleBetChange = (val) => {
    const v = Math.min(Math.max(1, Math.floor(val)), state.balance);
    setBet(v);
    setGlobalBet(v);
  };

  return (
    <div className="orig-layout">
      <div className="felt orig-stage">
        <div className="lumen-track">
          {Array.from({ length: lanes }, (_, i) => (
            <div key={i} className={`lumen-lane ${i < steps ? 'crossed' : ''} ${playing && i === steps ? 'next' : ''}`}>
              <span>{i + 1}</span>
            </div>
          ))}
        </div>
        <img className="lumen-fox" src="/art/icons/fox.svg" alt="" style={{ left: `${Math.min(92, 4 + (steps / Math.max(1, lanes)) * 88)}%` }} />
        <div className="orig-mult">{playing || result ? `${(result?.mult ?? mult).toFixed(2)}x` : 'Ready'}</div>
        {playing && <div className="orig-next">Next lane {nextMult.toFixed(2)}x</div>}
        {result && <div className={`orig-result ${result.won ? 'win' : 'lose'}`}>{result.won ? `Cashed ${result.payout} CR` : 'The lane caught the fox'}</div>}
      </div>
      <div className="control-panel orig-controls">
        <div className="orig-row">
          {LEVELS.map((level) => (
            <button key={level} disabled={playing} className={difficulty === level ? 'chip-on' : 'chip-off'} onClick={() => setDifficulty(level)}>{level}</button>
          ))}
        </div>
        <label>Bet</label>
        <input type="number" value={bet} disabled={playing} onChange={(e) => handleBetChange(Number(e.target.value))} />
        {playing ? (
          <>
            <button className="play-btn" disabled={busy} onClick={step}>CROSS</button>
            <button className="cash-btn" disabled={busy || steps < 1} onClick={cashout}>CASH OUT {Math.floor(bet * mult)} CR</button>
          </>
        ) : (
          <button className="play-btn" disabled={bet > state.balance} onClick={start}>START RUN</button>
        )}
      </div>
    </div>
  );
}
