-- Retention report — OWNER ONLY.
-- Run these in the Supabase SQL editor (project owner / service role). anon &
-- authenticated have no SELECT on public.telemetry_events.
--
-- Scope notes:
--   * QA is excluded at the source (localhost telemetry is dropped before send),
--     so there is no QA flag to filter here.
--   * Practice is never "official": every real-game query filters mode <> 'practice'.
--   * "No younger cohorts" — each query only counts browsers/games old enough to
--     have lived through the full observation window, so rates are not diluted by
--     cohorts that have not had time to come back.
--   * occurred_at is the client UTC occurrence; all day math is in UTC.

-- ===========================================================================
-- 1a. REPLAY cohort — 24h distinct-game first-move rate, per stage + arm.
--     Anchor = each browser's FIRST classic `eligible` event (the replay-feature
--     anchor). stage/arm are pinned FROM THAT anchor row (no min() across events →
--     baseline and replay are never mixed). Converted = a first_move in a DIFFERENT
--     real classic game, STRICTLY AFTER the anchor and within 24h.
--     Rows for stage='baseline' are the comparable pre-period control; stage='replay'
--     is the treated period. Only mature anchors (full 24h window elapsed) count.
-- ===========================================================================
with replay_anchor as (
  select distinct on (stage, arm, browser_id)
         browser_id, stage, arm,
         occurred_at as anchor_at, game_id as anchor_game
  from public.telemetry_events
  where event_type = 'eligible' and coalesce(mode, '') = 'classic'
    and stage in ('replay', 'baseline')
  order by stage, arm, browser_id, occurred_at, game_id
),
replay_converted as (
  select a.browser_id, a.stage, a.arm,
    exists (
      select 1 from public.telemetry_events fm
      where fm.browser_id = a.browser_id
        and fm.event_type = 'first_move'
        and fm.mode in ('classic','daily')
        and fm.game_id is distinct from a.anchor_game   -- a different game
        and fm.occurred_at > a.anchor_at                -- strictly after the anchor
        and fm.occurred_at <= a.anchor_at + interval '24 hours'
    ) as converted
  from replay_anchor a
  where a.anchor_at <= now() - interval '24 hours'      -- mature anchors only
)
select stage, arm,
       count(*) as cohort_size,
       count(*) filter (where converted) as converted,
       round(100.0 * count(*) filter (where converted) / nullif(count(*), 0), 1) as pct_24h_distinct_game
from replay_converted
group by stage, arm
order by stage, arm;

-- ===========================================================================
-- 1b. POOL cohort — 24h distinct-game first-move rate, per stage + arm.
--     Same shape as 1a but the anchor is each browser's FIRST real classic
--     `first_move` (the piece-pool anchor). stage/arm pinned from that anchor row.
--     Rows for stage='baseline' are the pre-period control; stage='pool' is treated.
-- ===========================================================================
with pool_anchor as (
  select distinct on (stage, arm, browser_id)
         browser_id, stage, arm,
         occurred_at as anchor_at, game_id as anchor_game
  from public.telemetry_events
  where event_type = 'first_move' and coalesce(mode, '') = 'classic'
    and stage in ('pool', 'baseline')
  order by stage, arm, browser_id, occurred_at, game_id
),
pool_converted as (
  select a.browser_id, a.stage, a.arm,
    exists (
      select 1 from public.telemetry_events fm
      where fm.browser_id = a.browser_id
        and fm.event_type = 'first_move'
        and fm.mode in ('classic','daily')
        and fm.game_id is distinct from a.anchor_game   -- a different game
        and fm.occurred_at > a.anchor_at                -- strictly after the anchor
        and fm.occurred_at <= a.anchor_at + interval '24 hours'
    ) as converted
  from pool_anchor a
  where a.anchor_at <= now() - interval '24 hours'      -- mature anchors only
)
select stage, arm,
       count(*) as cohort_size,
       count(*) filter (where converted) as converted,
       round(100.0 * count(*) filter (where converted) / nullif(count(*), 0), 1) as pct_24h_distinct_game
from pool_converted
group by stage, arm
order by stage, arm;

-- ===========================================================================
-- 1c. EFFECTS cohort — 24h distinct-game first-move rate ACROSS modes, per stage+arm.
--     Anchor = each browser's FIRST official `first_move` in ANY mode (classic or
--     daily). The mode whitelist means practice/demo never anchor or convert.
--     stage/arm pinned FROM THE ANCHOR row (per-stage distinct on → a browser's older
--     baseline exposure keeps its own baseline anchor and never removes it from
--     effects). Converted = a first_move in a DIFFERENT real game (either mode),
--     STRICTLY AFTER the anchor and within 24h (same-game resume is not a conversion).
--     Compare the concurrent control and treatment within stage='effects'. Baseline
--     rows are reported separately for the pre-period. Only
--     mature anchors (full 24h window elapsed) count.
-- ===========================================================================
with effects_anchor as (
  select distinct on (stage, arm, browser_id)
         browser_id, stage, arm,
         occurred_at as anchor_at, game_id as anchor_game
  from public.telemetry_events
  where event_type = 'first_move' and mode in ('classic', 'daily')
    and stage in ('effects', 'baseline')
  order by stage, arm, browser_id, occurred_at, game_id
),
effects_converted as (
  select a.browser_id, a.stage, a.arm,
    exists (
      select 1 from public.telemetry_events fm
      where fm.browser_id = a.browser_id
        and fm.event_type = 'first_move'
        and fm.mode in ('classic','daily')
        and fm.game_id is distinct from a.anchor_game   -- a different game
        and fm.occurred_at > a.anchor_at                -- strictly after the anchor
        and fm.occurred_at <= a.anchor_at + interval '24 hours'
    ) as converted
  from effects_anchor a
  where a.anchor_at <= now() - interval '24 hours'      -- mature anchors only
)
select stage, arm,
       count(*) as cohort_size,
       count(*) filter (where converted) as converted,
       round(100.0 * count(*) filter (where converted) / nullif(count(*), 0), 1) as pct_24h_distinct_game
from effects_converted
group by stage, arm
order by stage, arm;

-- ===========================================================================
-- 2. Daily retention (D1 and D7), per mode + stage + arm. active_day is one row
--    per UTC day per mode; active_day uses the UTC date of actual play.
--    d0 = first active date. D1 = active again on d0+1. D7 = active again on the exact seventh day. stage/arm are pinned at d0 (no baseline/arm mixing).
--
--    Fully-elapsed return windows only: the D1 return day (d0+1) must itself be
--    over, so the cohort is d0 <= today-2. The D7 window ends d0+7, so d0 <= today-8.
--    Practice excluded; QA excluded at source.
-- ===========================================================================
with active_days as (
  select distinct browser_id, mode, stage, arm,
         (occurred_at at time zone 'utc')::date as active_date
  from public.telemetry_events
  where event_type = 'active_day' and coalesce(mode, '') <> 'practice'
),
first_day as (
  select distinct on (stage, arm, browser_id, mode)
         browser_id, mode, stage, arm, active_date as d0
  from active_days
  order by stage, arm, browser_id, mode, active_date
),
returns as (
  select f.browser_id, f.mode, f.stage, f.arm, f.d0,
    exists (select 1 from active_days a
            where a.browser_id = f.browser_id and a.mode = f.mode
              and a.active_date = f.d0 + 1) as d1,
    exists (select 1 from active_days a
            where a.browser_id = f.browser_id and a.mode = f.mode
              and a.active_date = f.d0 + 7) as d7
  from first_day f
)
select mode, stage, arm,
  count(*) filter (where d0 <= (now() at time zone 'utc')::date - 2) as d1_cohort,
  count(*) filter (where d1 and d0 <= (now() at time zone 'utc')::date - 2) as d1_returned,
  round(100.0 * count(*) filter (where d1 and d0 <= (now() at time zone 'utc')::date - 2)
        / nullif(count(*) filter (where d0 <= (now() at time zone 'utc')::date - 2), 0), 1) as d1_pct,
  count(*) filter (where d0 <= (now() at time zone 'utc')::date - 8) as d7_cohort,
  count(*) filter (where d7 and d0 <= (now() at time zone 'utc')::date - 8) as d7_returned,
  round(100.0 * count(*) filter (where d7 and d0 <= (now() at time zone 'utc')::date - 8)
        / nullif(count(*) filter (where d0 <= (now() at time zone 'utc')::date - 8), 0), 1) as d7_pct
from returns
group by mode, stage, arm
order by mode, stage, arm;

-- ===========================================================================
-- 3. Abandonment — real games started (`start`) that never reached `end`.
--    Only games started > 24h ago (time to finish) count. Per stage + arm.
-- ===========================================================================
with started as (
  select distinct on (stage,arm,browser_id) game_id,stage,arm
  from public.telemetry_events
  where event_type = 'start' and coalesce(mode, '') <> 'practice'
    and occurred_at <= now() - interval '24 hours'
  order by stage,arm,browser_id,occurred_at,game_id
),
ended as (
  select distinct game_id
  from public.telemetry_events
  where event_type = 'end'
)
select s.stage, s.arm,
  count(*) as started,
  count(*) filter (where e.game_id is null) as abandoned,
  round(100.0 * count(*) filter (where e.game_id is null) / nullif(count(*), 0), 1) as pct_abandoned
from started s
left join ended e using (game_id)
group by s.stage, s.arm
order by s.stage, s.arm;

-- ===========================================================================
-- 4. P90 moves at game end, per stage + arm (real games).
-- ===========================================================================
select stage, arm,
  count(*) as finished_games,
  percentile_cont(0.9) within group (order by moves) as p90_moves
from public.telemetry_events
where event_type = 'end' and coalesce(mode, '') <> 'practice' and moves is not null
group by stage, arm
order by stage, arm;

-- ===========================================================================
-- 5. Practice completion — practice games with a practice_start that also
--    reached practice_end.
-- ===========================================================================
with practice as (
  select game_id,stage,arm,bool_or(event_type='practice_start') as started,
    bool_or(event_type='practice_end' and success) as won
  from public.telemetry_events where mode='practice'
  group by game_id,stage,arm
)
select stage,arm,count(*) filter(where started) as attempts,
       count(*) filter(where started and won) as successes
from practice group by stage,arm order by stage,arm;

-- Daily completion belongs to the challenge date. Count each browser/date once
-- even when a player retries; leave enough time for the day to elapse.
with attempts as (
  select browser_id,challenge_date,stage,arm,bool_or(event_type='first_move') as played,
    bool_or(event_type='daily_credit') as completed,
    bool_or(event_type='daily_continue') as continued
  from public.telemetry_events where mode='daily' and challenge_date < (now() at time zone 'utc')::date
    and challenge_date is not null
  group by browser_id,challenge_date,stage,arm
)
select stage,arm,count(*) filter(where played) as played,
  count(*) filter(where played and completed) as completed,
  count(*) filter(where played and completed and continued) as continued,
  round(100.0*count(*) filter(where played and completed)/nullif(count(*) filter(where played),0),1) as pct_completed,
  round(100.0*count(*) filter(where played and completed and continued)/nullif(count(*) filter(where played and completed),0),1) as pct_continued
from attempts group by stage,arm order by stage,arm;
