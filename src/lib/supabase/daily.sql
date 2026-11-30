-- The shared puzzle: one row per day. Written only by the server with the
-- service role key, so there are deliberately NO policies for normal users.
create table if not exists public.daily_challenges (
  date        date primary key,
  number      integer not null,
  rounds      jsonb not null,
  created_at  timestamptz not null default now()
);

alter table public.daily_challenges enable row level security;

grant select, insert on public.daily_challenges to service_role;

-- A player's finished daily, one row per user per day. squares is a string
-- like 'ggyrg' (g = green, y = yellow, r = red).
create table if not exists public.daily_results (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date        date not null,
  squares     text not null check (squares ~ '^[gyr]{5}$'),
  points      integer not null check (points between 0 and 500),
  created_at  timestamptz not null default now(),
  primary key (user_id, date)
);

alter table public.daily_results enable row level security;

create policy "daily_results: read own"
  on public.daily_results for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "daily_results: insert own"
  on public.daily_results for insert to authenticated
  with check ((select auth.uid()) = user_id);

grant select, insert on public.daily_results to authenticated;

-- No update policy: the first finished result for a day counts, so clearing
-- your browser data can't be used to replay a day for a better score.