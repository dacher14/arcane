alter table game_rounds drop constraint if exists game_rounds_game_check;

create table if not exists casino_claims (
  user_id uuid primary key references users(id),
  free_credits_used integer not null default 0,
  daily_last_claimed timestamptz,
  daily_streak integer not null default 0,
  achievements_unlocked jsonb not null default '[]'::jsonb,
  achievements_claimed jsonb not null default '[]'::jsonb
);
