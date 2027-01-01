'use client';

const SUIT = { '♠': 'Spades', '♥': 'Hearts', '♦': 'Diamonds', '♣': 'Clubs' };

export function cardSrc(card) {
  const suit = SUIT[card?.suit];
  const rank = card?.value ?? card?.rank;
  if (!suit || rank == null || rank === '') return '/art/cards/back.png';
  return `/art/cards/card${suit}${rank}.png`;
}

export default function PlayingCard({ card, hidden = false, size = '', delay = 0, className = '' }) {
  const faceDown = hidden || card?.hidden || !card;
  const rank = card?.value ?? card?.rank;
  return (
    <img
      className={`playing-card ${size} ${className}`.trim()}
      src={faceDown ? '/art/cards/back.png' : cardSrc(card)}
      alt={faceDown ? 'Face-down card' : `${rank} of ${card?.suit || ''}`}
      style={{ animationDelay: `${delay}ms` }}
      draggable={false}
    />
  );
}
