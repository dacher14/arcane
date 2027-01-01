# ARCANE

University demonstration of a casino-style gaming platform. **Educational simulation, virtual credits only.** There are no deposits, withdrawals, payments, or exchanges of DEMO CREDITS for money.

This version is Offline Casino rebranded as ARCANE: the same 18 games, lobby, layouts, and flows, with ARCANE name, palette, typography, and English UI.

The previous hand-built version is preserved as the `v1-original` tag and branch. The earlier three-game hybrid is preserved as the `v2-hybrid` tag and branch.

## What this version is

The playable app is a port of [Offline Casino](https://github.com/Piotrunius/Offline-Casino) by Piotrunius (MIT). ARCANE keeps only what that base lacks and the brief needs: registration, login, guest sessions, a shared 10,000 DEMO CREDIT wallet in Postgres, history, and a protected admin desk.

Offline Casino cheat tools, local balance import/export, and the feedback webhook are not included.

Game outcomes settle on the ARCANE server. Crash, Mines, and Dice are server-authoritative. The other 15 games also settle through `POST /api/casino`. Cosmetic animation can still use local randomness; the paid result comes from the server.

## Stack

- Next.js App Router, TypeScript, Tailwind CSS
- PostgreSQL on the published host (`DATABASE_URL`)
- PGlite for local development when `DATABASE_URL` is unset
- Server-side game settlement with Node `crypto` randomness (not a certified RNG)

## Games

Dice, Mines, Crash, Scratch Cards, Limbo, Coin Flip, Tower, Keno, Blackjack, Slots, War, HiLo, Baccarat, Dragon Tiger, Video Poker, Tic Tac Toe, Sicbo, and 3 Card Poker. Originals: Plinko, Lumen Run, Arcane Boxes, and Rune Coins.

New accounts and guest sessions start with 10,000 DEMO CREDITS.

## Credits

- Offline Casino, Copyright (c) 2025-2026 Piotrunius, MIT License. See `licenses/Offline-Casino-MIT.txt`.
- Kenney Board Game Pack (playing cards, chips, and dice), CC0 1.0. Source: https://kenney.nl/assets/boardgame-pack and https://opengameart.org/content/boardgame-pack. License text: `licenses/Kenney-Boardgame-CC0.txt`. Credit is optional; Kenney asks that Kenney.nl be named when convenient.
- Slot symbols, mines gem and bomb, crash rocket, and coin art are original SVG drawings made for ARCANE.
- Lobby tiles and promo banners are original ARCANE illustrations: glossy crystal objects on per-game gradients. They are not copied from another casino.
- Type: Cinzel and Outfit from Google Fonts (SIL Open Font License). Icons: Lucide (ISC). Motion: Framer Motion (MIT).
- Sound effects are original Web Audio tones and noise generated in the browser. There is no lobby soundtrack.
- ARCANE accounts, wallet, admin desk, and server settlement are original to this project.

## Local run

```bash
npm install
npm test
npm run lint
npm run typecheck
npm run build
env -u DATABASE_URL npm run dev
```

Admin access uses `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Those values are never committed. If they are unset, the admin desk stays closed.

## Publish

The app declares Postgres in `cursor-app.json`. Production data lives in that database, not in a local SQLite file.
