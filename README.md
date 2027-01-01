# ARCANE

University demonstration of a casino-style gaming platform. **Educational simulation, virtual credits only.** There are no deposits, withdrawals, payments, or exchanges of DEMO CREDITS for money.

## Stack

- Next.js App Router, TypeScript, Tailwind CSS
- PostgreSQL on the published host (`DATABASE_URL`)
- PGlite for local development when `DATABASE_URL` is unset
- Server-side game settlement with Node `crypto` randomness (not a certified RNG)

## Games

- **Crash** — multiplier grows over time; cash out before the server crash point
- **Mines** — 5×5 board, configurable mines, reveal / cash out
- **Dice** — target, Above/Below, win chance, house-edge multiplier

New accounts and guest sessions start with 10,000 DEMO CREDITS.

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
