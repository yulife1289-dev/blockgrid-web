-- Synthetic offline timestamps, inserted only in an isolated test database.
insert into public.telemetry_events(event_id,browser_id,event_type,game_id,mode,rule_version,stage,arm,occurred_at)
select 'cohort-'||ordinal, 'returning-browser', kind, game, mode, 'v1', stage, arm,
       date_trunc('day', now() at time zone 'utc') at time zone 'utc' - age
from (values
  (1,'eligible','b1','classic','baseline','control',interval '25 days'),
  (2,'eligible','r1','classic','replay','treatment',interval '21 days'),
  (3,'first_move','r2','classic','replay','treatment',interval '20 days 14 hours'),
  (4,'first_move','p1','classic','pool','control',interval '15 days'),
  (5,'first_move','p2','classic','pool','control',interval '14 days 18 hours'),
  (6,'active_day','d0','daily','daily','control',interval '12 days'),
  (7,'active_day','d1','daily','daily','control',interval '11 days'),
  (8,'active_day','d3','daily','daily','control',interval '9 days')
) data(ordinal,kind,game,mode,stage,arm,age);
