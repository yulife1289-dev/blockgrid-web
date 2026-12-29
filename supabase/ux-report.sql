-- Owner only, local schema 003. Use exposure markers so old builds cannot
-- dilute the rates. A game contributes at most one row to each aggregate.
with runs as (
  select browser_id,game_id,mode,stage,arm,
    min(occurred_at) filter(where event_type='start') as started,
    min(occurred_at) filter(where event_type='first_move') as placed,
    min(moves) filter(where event_type='first_clear') as first_clear,
    count(*) filter(where event_type='drag_start') as drags,
    count(*) filter(where event_type='invalid_drop') as invalid,
    count(*) filter(where event_type='placement_cancelled') as cancelled,
    count(*) filter(where event_type='drop_valid') as valid,
    max(lines) filter(where event_type='session_summary') as final_lines,
    max(max_combo) as best_combo,
    bool_or(event_type='practice_offered') as eligible,
    min(occurred_at) filter(where event_type='replay_started') as replay,
    min(occurred_at) filter(where event_type='session_summary') as finished
  from public.telemetry_events
  where mode in ('classic','daily') and game_id is not null
  group by browser_id,game_id,mode,stage,arm
  having bool_or(event_type in ('first_pickup','session_summary','first_clear','drag_start'))
), practice as (
  select browser_id,game_id,min(occurred_at) as tried from public.telemetry_events
  where mode='practice' and event_type='practice_start' group by browser_id,game_id
)
select mode,stage,arm,count(*) as sessions,
 round(avg(extract(epoch from placed-started)) filter(where placed>=started),2) as seconds_to_first_move,
 round(avg(first_clear),2) as moves_to_first_clear,
 round(sum(invalid)::numeric/nullif(sum(invalid+valid),0),4) as invalid_drop_rate,
 round(sum(cancelled)::numeric/nullif(sum(drags),0),4) as cancellation_rate,
 round(avg(final_lines),2) as avg_final_lines,
 round(avg(best_combo),2) as avg_highest_combo,
 round(avg(coalesce(replay between finished and finished+interval '24 hours',false)::int) filter(where finished<=now()-interval '24 hours'),4) as replay_rate,
 round(avg(coalesce(tried between finished and finished+interval '24 hours',false)::int) filter(where eligible and finished<=now()-interval '24 hours'),4) as practice_adoption
from runs r left join practice p on p.browser_id=r.browser_id and p.game_id='practice-'||r.game_id
group by mode,stage,arm order by mode,stage,arm;
