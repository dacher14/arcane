'use client';

import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useCasino } from '../context/CasinoContext';

export const LOBBY_GAMES = [
  { id: 'plinko', name: 'Plinko', category: 'originals', edge: '3%' },
  { id: 'lumen', name: 'Lumen Run', category: 'originals', edge: '3%' },
  { id: 'boxes', name: 'Arcane Boxes', category: 'originals', edge: '3%' },
  { id: 'coins', name: 'Rune Coins', category: 'originals', edge: '3%' },
  { id: 'crash', name: 'Crash', category: 'instant', edge: '4%' },
  { id: 'mines', name: 'Mines', category: 'instant', edge: '3%' },
  { id: 'limbo', name: 'Limbo', category: 'instant', edge: '2%' },
  { id: 'tower', name: 'Tower', category: 'instant', edge: '3%' },
  { id: 'scratchcards', name: 'Scratch Cards', category: 'instant', edge: '3-5%' },
  { id: 'slots', name: 'Slots', category: 'instant', edge: '3-10%' },
  { id: 'tictactoe', name: 'Tic Tac Toe', category: 'instant', edge: 'varies' },
  { id: 'dice', name: 'Dice', category: 'dice', edge: '2%' },
  { id: 'sicbo', name: 'Sicbo', category: 'dice', edge: 'varies' },
  { id: 'keno', name: 'Keno', category: 'dice', edge: '5%' },
  { id: 'coinflip', name: 'Coin Flip', category: 'dice', edge: '2%' },
  { id: 'blackjack', name: 'Blackjack', category: 'cards', edge: '0.5%' },
  { id: 'hilo', name: 'Hi-Lo', category: 'cards', edge: '3%' },
  { id: 'war', name: 'War', category: 'cards', edge: '2.5%' },
  { id: 'baccarat', name: 'Baccarat', category: 'cards', edge: '1.06%' },
  { id: 'dragontiger', name: 'Dragon Tiger', category: 'cards', edge: '3.73%' },
  { id: 'videopoker', name: 'Video Poker', category: 'cards', edge: '0.5-5%' },
  { id: 'threecardpoker', name: '3 Card Poker', category: 'cards', edge: '2.01%' },
];

export const LOBBY_CATEGORIES = [
  { id: 'all', label: 'Lobby' },
  { id: 'originals', label: 'Originals' },
  { id: 'instant', label: 'Instant' },
  { id: 'dice', label: 'Dice' },
  { id: 'cards', label: 'Cards' },
];

const PROMOS = [
  {
    id: 'originals',
    image: '/art/promo/originals.jpg',
    kicker: 'ARCANE Originals',
    title: 'Crystal games, settled on the server',
    action: 'originals',
  },
  {
    id: 'instant',
    image: '/art/promo/instant.jpg',
    kicker: 'Instant play',
    title: 'Crash, Dice, and the rest of the floor',
    action: 'instant',
  },
];

function rtpLabel(edge) {
  if (edge === 'varies') return 'RTP varies by play';
  if (edge.includes('-')) {
    const [low, high] = edge.replace('%', '').split('-').map(Number);
    return `RTP ${Math.round((100 - high) * 10) / 10}–${Math.round((100 - low) * 10) / 10}%`;
  }
  const rtp = Math.round((100 - Number(edge.replace('%', ''))) * 10) / 10;
  return `RTP ${rtp}%`;
}

function categoryLabel(id) {
  return LOBBY_CATEGORIES.find((item) => item.id === id)?.label || 'Casino';
}

function GameTile({ game, playsToday, onSelectGame }) {
  return (
    <button type="button" className="stake-tile" onClick={() => onSelectGame?.(game.id)}>
      <span className="stake-art">
        <img src={`/art/lobby/${game.id}.jpg`} alt="" />
        <span className="stake-shade" />
        <span className="stake-copy">
          <strong>{game.name}</strong>
          <em>{categoryLabel(game.category)}</em>
        </span>
      </span>
      <span className="stake-live">
        <i />
        {rtpLabel(game.edge)}
        {playsToday > 0 ? ` · ${playsToday} ${playsToday === 1 ? 'play' : 'plays'} today` : ''}
      </span>
    </button>
  );
}

function GameRail({ title, games, playsToday, onSelectGame }) {
  const scroller = useRef(null);
  const move = (direction) => {
    scroller.current?.scrollBy({ left: direction * 280, behavior: 'smooth' });
  };
  if (!games.length) return null;
  return (
    <section className="stake-rail">
      <div className="stake-rail-head">
        <h2>{title}</h2>
        <div className="stake-rail-nav">
          <button type="button" aria-label={`Previous ${title}`} onClick={() => move(-1)}><ChevronLeft size={18} /></button>
          <button type="button" aria-label={`Next ${title}`} onClick={() => move(1)}><ChevronRight size={18} /></button>
        </div>
      </div>
      <div className="stake-rail-track" ref={scroller}>
        {games.map((game) => (
          <GameTile key={game.id} game={game} playsToday={playsToday[game.id] || 0} onSelectGame={onSelectGame} />
        ))}
      </div>
    </section>
  );
}

export default function Dashboard({ onSelectGame, category = 'all', onCategory }) {
  const { state } = useCasino();
  const [query, setQuery] = useState('');
  const [promo, setPromo] = useState(0);
  const history = state.history || [];

  useEffect(() => {
    const timer = setInterval(() => setPromo((value) => (value + 1) % PROMOS.length), 6000);
    return () => clearInterval(timer);
  }, []);

  const playsToday = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const counts = {};
    history.forEach((round) => {
      if (round.timestamp >= start.getTime()) counts[round.game] = (counts[round.game] || 0) + 1;
    });
    return counts;
  }, [history]);

  const needle = query.trim().toLowerCase();
  const visible = LOBBY_GAMES.filter((game) => {
    const inCategory = category === 'all' || game.category === category;
    const inSearch = !needle || game.name.toLowerCase().includes(needle);
    return inCategory && inSearch;
  });
  const browsing = category === 'all' && !needle;
  const slide = PROMOS[promo];

  return (
    <div className="stake-lobby">
      <div className="stake-promo">
        <img src={slide.image} alt="" />
        <div className="stake-promo-copy">
          <p>{slide.kicker}</p>
          <h1>{slide.title}</h1>
          <button type="button" onClick={() => onCategory?.(slide.action)}>Browse</button>
        </div>
        <div className="stake-promo-nav">
          <button type="button" aria-label="Previous banner" onClick={() => setPromo((value) => (value + PROMOS.length - 1) % PROMOS.length)}><ChevronLeft size={18} /></button>
          <button type="button" aria-label="Next banner" onClick={() => setPromo((value) => (value + 1) % PROMOS.length)}><ChevronRight size={18} /></button>
        </div>
        <div className="stake-promo-dots">
          {PROMOS.map((item, index) => (
            <button key={item.id} type="button" aria-label={item.kicker} className={index === promo ? 'on' : ''} onClick={() => setPromo(index)} />
          ))}
        </div>
      </div>

      <label className="stake-search">
        <Search size={18} />
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search games" />
      </label>

      <div className="stake-tabs" role="tablist" aria-label="Game categories">
        {LOBBY_CATEGORIES.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={category === item.id}
            className={category === item.id ? 'on' : ''}
            onClick={() => onCategory?.(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {browsing ? (
        LOBBY_CATEGORIES.filter((item) => item.id !== 'all').map((item) => (
          <GameRail
            key={item.id}
            title={item.label}
            games={LOBBY_GAMES.filter((game) => game.category === item.id)}
            playsToday={playsToday}
            onSelectGame={onSelectGame}
          />
        ))
      ) : (
        <div className="stake-grid">
          {visible.map((game) => (
            <GameTile key={game.id} game={game} playsToday={playsToday[game.id] || 0} onSelectGame={onSelectGame} />
          ))}
          {visible.length === 0 && <p className="stake-empty">No games match that search.</p>}
        </div>
      )}

      <p className="stake-note">Virtual credits only. RTP is the published return for each game. Play counts are your own rounds from today.</p>
    </div>
  );
}
