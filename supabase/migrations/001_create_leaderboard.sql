create table if not exists public.leaderboard_entries (
  id bigint generated always as identity primary key,
  game_id text not null unique,
  player_name text not null,
  mode text not null default 'classic',
  score integer not null,
  created_at timestamptz not null default now(),
  constraint leaderboard_player_name_length check (char_length(btrim(player_name)) between 1 and 20),
  constraint leaderboard_mode_classic check (mode = 'classic'),
  constraint leaderboard_score_nonnegative check (score >= 0)
);

create index if not exists leaderboard_mode_score_created_idx
  on public.leaderboard_entries (mode, score desc, created_at asc);

revoke all on public.leaderboard_entries from anon, authenticated;
grant select, insert on public.leaderboard_entries to anon, authenticated;
grant usage, select on sequence public.leaderboard_entries_id_seq to anon, authenticated;

alter table public.leaderboard_entries enable row level security;

drop policy if exists leaderboard_entries_public_read on public.leaderboard_entries;
create policy leaderboard_entries_public_read
  on public.leaderboard_entries
  for select
  to anon, authenticated
  using (true);

drop policy if exists leaderboard_entries_public_insert on public.leaderboard_entries;
create policy leaderboard_entries_public_insert
  on public.leaderboard_entries
  for insert
  to anon, authenticated
  with check (
    mode = 'classic'
    and char_length(btrim(player_name)) between 1 and 20
    and score >= 0
  );

revoke update, delete on public.leaderboard_entries from anon, authenticated;
