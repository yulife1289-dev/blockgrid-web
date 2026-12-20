-- Retention rollout: a separate v2 leaderboard store + anonymous telemetry.
-- The original public.leaderboard_entries (001) is left untouched.

-- ---------------------------------------------------------------------------
-- leaderboard_entries_v2: same shape/ordering/permissions as v1, separate store
-- so v2-rule scores never mix with v1. Unique game_id keeps submits idempotent.
-- ---------------------------------------------------------------------------
create table if not exists public.leaderboard_entries_v2 (
  id bigint generated always as identity primary key,
  game_id text not null unique,
  player_name text not null,
  mode text not null default 'classic',
  score integer not null,
  created_at timestamptz not null default now(),
  constraint leaderboard_v2_player_name_length check (char_length(btrim(player_name)) between 1 and 20),
  constraint leaderboard_v2_mode_classic check (mode = 'classic'),
  constraint leaderboard_v2_score_nonnegative check (score >= 0)
);

create index if not exists leaderboard_v2_mode_score_created_idx
  on public.leaderboard_entries_v2 (mode, score desc, created_at asc);

revoke all on public.leaderboard_entries_v2 from anon, authenticated;
grant select, insert on public.leaderboard_entries_v2 to anon, authenticated;
grant usage, select on sequence public.leaderboard_entries_v2_id_seq to anon, authenticated;

alter table public.leaderboard_entries_v2 enable row level security;

drop policy if exists leaderboard_v2_public_read on public.leaderboard_entries_v2;
create policy leaderboard_v2_public_read
  on public.leaderboard_entries_v2
  for select
  to anon, authenticated
  using (true);

drop policy if exists leaderboard_v2_public_insert on public.leaderboard_entries_v2;
create policy leaderboard_v2_public_insert
  on public.leaderboard_entries_v2
  for insert
  to anon, authenticated
  with check (
    mode = 'classic'
    and char_length(btrim(player_name)) between 1 and 20
    and score >= 0
  );

revoke update, delete on public.leaderboard_entries_v2 from anon, authenticated;

-- ---------------------------------------------------------------------------
-- telemetry_events: anonymous, insert-only. No player names, no board state.
-- event_id is unique → retries/refreshes dedupe at the DB as a backstop to the
-- client guard. Clients may only INSERT; reads are owner-only (no select grant,
-- no select policy), so the retention report runs as the project owner.
-- ---------------------------------------------------------------------------
create table if not exists public.telemetry_events (
  id bigint generated always as identity primary key,
  event_id text not null unique,
  browser_id text not null,
  event_type text not null,
  game_id text,
  mode text,
  rule_version text,
  moves integer,
  lines integer,
  stage text,
  arm text,
  success boolean,
  challenge_date date,
  occurred_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint telemetry_event_type_allowlist check (
    event_type in (
      'visit', 'start', 'first_move', 'resume', 'eligible', 'end',
      'practice_start', 'practice_end', 'daily_credit', 'daily_continue', 'active_day'
    )
  ),
  constraint telemetry_moves_nonnegative check (moves is null or moves >= 0),
  constraint telemetry_lines_nonnegative check (lines is null or lines >= 0),
  constraint telemetry_browser_id_len check (char_length(browser_id) between 1 and 100),
  constraint telemetry_event_id_len check (char_length(event_id) between 1 and 200)
);

-- Cohort / arm rollups (24h conversion, abandonment, P90 moves).
create index if not exists telemetry_cohort_idx
  on public.telemetry_events (event_type, stage, arm, occurred_at);
-- Per-browser daily retention lookups.
create index if not exists telemetry_browser_day_idx
  on public.telemetry_events (browser_id, event_type, mode, occurred_at);
-- Per-game joins (start↔end, practice_start↔practice_end).
create index if not exists telemetry_game_idx
  on public.telemetry_events (game_id, event_type);

revoke all on public.telemetry_events from anon, authenticated;
grant insert on public.telemetry_events to anon, authenticated;
grant usage, select on sequence public.telemetry_events_id_seq to anon, authenticated;

alter table public.telemetry_events enable row level security;

-- Insert-only, allowlisted. No select/update/delete policy ⇒ clients cannot read.
drop policy if exists telemetry_public_insert on public.telemetry_events;
create policy telemetry_public_insert
  on public.telemetry_events
  for insert
  to anon, authenticated
  with check (
    char_length(browser_id) between 1 and 100
    and char_length(event_id) between 1 and 200
    and event_type in (
      'visit', 'start', 'first_move', 'resume', 'eligible', 'end',
      'practice_start', 'practice_end', 'daily_credit', 'daily_continue', 'active_day'
    )
    and (moves is null or moves >= 0)
    and (lines is null or lines >= 0)
  );
