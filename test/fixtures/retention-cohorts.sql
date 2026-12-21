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

-- Effects cohort fixtures: both arms, maturation, same-game resume, cross-mode.
--  effects-tx (treatment): anchor e1 (classic) + conversion e2 (daily) within 24h → cross-mode convert.
--  effects-ct (control):   two first_moves on the SAME game e3 → resume, never a conversion.
--  effects-fresh (treatment): anchor only 2h old → immature, excluded from the cohort.
insert into public.telemetry_events(event_id,browser_id,event_type,game_id,mode,rule_version,stage,arm,occurred_at)
select 'effects-'||ordinal, browser, 'first_move', game, mode, 'v1', 'effects', arm,
       now() - age
from (values
  (1,'effects-tx','e1','classic','treatment',interval '10 days'),
  (2,'effects-tx','e2','daily','treatment',interval '9 days 20 hours'),
  (3,'effects-ct','e3','classic','control',interval '8 days'),
  (4,'effects-ct','e3','classic','control',interval '7 days 20 hours'),
  (5,'effects-fresh','e4','classic','treatment',interval '2 hours')
) data(ordinal,browser,game,mode,arm,age);
