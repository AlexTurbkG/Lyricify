-- One row per answered round. No lyric text is stored, only which song and how it went.
create table if not exists public.answers (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  source      text not null check (source in ('playlist', 'daily', 'practice')),
  mode        text not null check (mode in ('choice', 'finish', 'artist')),
  -- Kept as plain text with no foreign key, so it works whatever type playlists.id is.
  playlist_id text,
  track_id    text not null,
  title       text not null,
  artist      text not null,
  result      text not null check (result in ('correct', 'close', 'wrong')),
  points      integer not null default 0 check (points between 0 and 100),
  created_at  timestamptz not null default now()
);

create index if not exists answers_user_created_idx on public.answers (user_id, created_at desc);
create index if not exists answers_user_track_idx   on public.answers (user_id, track_id);

alter table public.answers enable row level security;

create policy "answers: read own"
  on public.answers for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "answers: insert own"
  on public.answers for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "answers: delete own"
  on public.answers for delete to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, delete on public.answers to authenticated;
grant usage, select on all sequences in schema public to authenticated;

alter table public.answers drop constraint if exists answers_mode_check;
alter table public.answers
  add constraint answers_mode_check check (mode in ('choice', 'finish', 'artist'));
-- No update policy on purpose: answers are append-only.