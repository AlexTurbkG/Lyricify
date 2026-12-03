-- A challenge: a shareable, fixed set of rounds that several players play.
-- ALL four tables are server-only: RLS is on with no policies, and browser
-- roles have no privileges. Only API routes (service role) read or write
-- them, so a player can never read the answers or edit a score.

create table if not exists public.challenges (
  id           uuid primary key default gen_random_uuid(),
  code         text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  seed         text not null,
  creator_id   uuid not null references auth.users (id) on delete cascade,
  source       text not null check (source in ('pool', 'playlist')),
  source_name  text not null default '',
  round_count  integer not null check (round_count between 1 and 10),
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null
);

create index if not exists challenges_creator_idx
  on public.challenges (creator_id, created_at desc);

-- The rounds WITH their answers, kept apart from `challenges` so a
-- `select *` on the public-ish metadata can never leak them.
create table if not exists public.challenge_rounds (
  challenge_id  uuid primary key references public.challenges (id) on delete cascade,
  rounds        jsonb not null
);

-- Who joined, and their final result once they finish.
create table if not exists public.challenge_players (
  challenge_id  uuid not null references public.challenges (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  joined_at     timestamptz not null default now(),
  finished_at   timestamptz,
  total_points  integer not null default 0 check (total_points between 0 and 1000),
  squares       text not null default '' check (squares ~ '^[gyr]{0,10}$'),
  primary key (challenge_id, user_id)
);

create index if not exists challenge_players_user_idx
  on public.challenge_players (user_id, joined_at desc);

-- One row per player per round. The row is created when the round is opened
-- (or a hint is requested) and finalised once, by the server, when the guess
-- is scored. The primary key makes a second answer for a round impossible.
create table if not exists public.challenge_answers (
  challenge_id  uuid not null,
  user_id       uuid not null,
  round_index   integer not null check (round_index between 0 and 9),
  hint_used     boolean not null default false,
  started_at    timestamptz not null default now(),
  answered_at   timestamptz,
  guess         text check (guess is null or char_length(guess) <= 300),
  result        text check (result in ('correct', 'close', 'wrong')),
  points        integer check (points between 0 and 100),
  primary key (challenge_id, user_id, round_index),
  foreign key (challenge_id, user_id)
    references public.challenge_players (challenge_id, user_id) on delete cascade,
  -- Either still open (nothing scored) or fully scored, never half and half.
  check (
    (answered_at is null and result is null and points is null)
    or (answered_at is not null and result is not null and points is not null)
  )
);

alter table public.challenges        enable row level security;
alter table public.challenge_rounds  enable row level security;
alter table public.challenge_players enable row level security;
alter table public.challenge_answers enable row level security;

-- Belt and braces: Supabase grants new tables to the browser roles by default.
revoke all on public.challenges, public.challenge_rounds,
              public.challenge_players, public.challenge_answers
  from anon, authenticated;

grant select, insert, update, delete
  on public.challenges, public.challenge_rounds,
     public.challenge_players, public.challenge_answers
  to service_role;