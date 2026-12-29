-- Local lab only. Install in the disposable test database after 002.
begin;
alter table public.telemetry_events add column if not exists max_combo integer check(max_combo >= 0);
alter table public.telemetry_events drop constraint telemetry_event_type_allowlist;
alter table public.telemetry_events add constraint telemetry_event_type_allowlist check(event_type in (
 'visit','start','first_move','resume','eligible','end','practice_start','practice_end','daily_credit','daily_continue','active_day',
 'first_pickup','first_clear','first_combo','invalid_drop','placement_cancelled','drag_start','drop_valid',
 'multi_clear','perfect_clear','personal_best','replay_started','practice_offered','session_summary'
));
-- The allowlist check applies to every role. New events require an official game.
alter policy telemetry_public_insert on public.telemetry_events with check (
 char_length(browser_id) between 1 and 100 and char_length(event_id) between 1 and 200
 and (moves is null or moves >= 0) and (lines is null or lines >= 0)
 and (max_combo is null or (event_type='session_summary' and max_combo >= 0))
 and (event_type in ('visit','start','first_move','resume','eligible','end','practice_start','practice_end','daily_credit','daily_continue','active_day')
   or (mode in ('classic','daily') and game_id is not null))
);
commit;
