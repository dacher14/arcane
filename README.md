# ARCANE

University demonstration of a casino-style gaming platform. **Educational simulation, virtual credits only.** There are no deposits, withdrawals, payments, or exchanges of DEMO CREDITS for money.

The previous hand-built version is preserved as the `v1-original` tag and branch.

## What this version is

ARCANE keeps its own server: registration, guest sessions, hashed passwords, httpOnly cookies, DEMO CREDIT wallet, idempotent bets, Postgres persistence, and server-side Crash, Mines, and Dice.

The Crash, Mines, and Dice table layouts are adapted from [Offline Casino](https://github.com/Piotrunius/Offline-Casino) by Piotrunius (MIT). That project is a client-side simulation: it stores balance in the browser and decides outcomes with `Math.random`. Those parts were not kept. Outcomes and balances are settled by the ARCANE server.

[vFair Games](https://github.com/vfairgames/vfair-games) was inspected and not used as the running base. It is Apache-2.0 and has server-side Dice and Mines, but it is a multi-service operator platform (NestJS, Redis, RabbitMQ, separate game apps), it has no Crash mode and no player registration, and it is not a fit for this published demo host.

Marlo's Casino is GPL-3.0 and was not copied. Repositories with no license or an unclear license were not copied.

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

## Credits

- Offline Casino, Copyright (c) 2025-2026 Piotrunius, MIT License. See `licenses/Offline-Casino-MIT.txt`.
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
