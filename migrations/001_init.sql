create table if not exists users (
  id uuid primary key,
  email text unique,
  password_hash text,
  display_name text not null,
  role text not null default 'player' check (role in ('player', 'admin')),
  is_guest boolean not null default false,
  balance integer not null default 10000 check (balance >= 0),
  created_at timestamptz not null default now()
);

create table if not exists sessions (
  token_hash text primary key,
  user_id uuid not null references users(id),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists sessions_user_id_idx on sessions (user_id);

create table if not exists wallet_transactions (
  id uuid primary key,
  user_id uuid not null references users(id),
  kind text not null,
  amount integer not null,
  balance_after integer not null,
  game text,
  round_id uuid,
  idempotency_key text,
  created_at timestamptz not null default now()
);

create unique index if not exists wallet_transactions_idempotency_idx
  on wallet_transactions (user_id, idempotency_key)
  where idempotency_key is not null;

create index if not exists wallet_transactions_user_created_idx
  on wallet_transactions (user_id, created_at desc);

create table if not exists game_rounds (
  id uuid primary key,
  user_id uuid not null references users(id),
  game text not null check (game in ('crash', 'mines', 'dice')),
  status text not null,
  bet integer not null check (bet > 0),
  payout integer not null default 0 check (payout >= 0),
  multiplier numeric(12, 4),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);

create index if not exists game_rounds_user_created_idx
  on game_rounds (user_id, created_at desc);

create index if not exists game_rounds_active_idx
  on game_rounds (user_id, game, status);

create table if not exists idempotency_records (
  user_id uuid not null references users(id),
  key text not null,
  route text not null,
  response jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);
