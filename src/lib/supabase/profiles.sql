-- One public-facing profile per user. Contains NO email or private data,
-- because other signed-in players can read it (needed to show opponent names).
create table if not exists public.profiles (
  user_id       uuid primary key references auth.users (id) on delete cascade,
  display_name  text not null check (char_length(display_name) between 3 and 20),
  avatar_emoji  text not null default '🎵' check (char_length(avatar_emoji) <= 16),
  avatar_color  text not null default '#1DB954' check (avatar_color ~ '^#[0-9A-Fa-f]{6}$'),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- Names are unique, ignoring case.
create unique index if not exists profiles_display_name_lower_idx
  on public.profiles (lower(display_name));

alter table public.profiles enable row level security;

drop policy if exists "profiles: read all" on public.profiles;
create policy "profiles: read all"
  on public.profiles for select to authenticated
  using (true);

drop policy if exists "profiles: insert own" on public.profiles;
create policy "profiles: insert own"
  on public.profiles for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update on public.profiles to authenticated;

-- Every new account gets a default name like "Player3fa91c" (they can change it).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, display_name)
  values (new.id, 'Player' || substr(replace(new.id::text, '-', ''), 1, 6))
  on conflict do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill accounts that already exist.
insert into public.profiles (user_id, display_name)
select id, 'Player' || substr(replace(id::text, '-', ''), 1, 6)
from auth.users
on conflict do nothing;