set role anon;
insert into public.telemetry_events(event_id,browser_id,game_id,mode,event_type,occurred_at,stage,arm,lines,moves,max_combo)
select 'ux-'||name,'ux-browser','ux-id','classic',name,now()-interval '2 days'+ms*interval '1 second','baseline','control',n,n,c
from (values ('start',0,0,null),('first_pickup',1,0,null),('first_move',3,1,null),('first_clear',5,4,null),
 ('practice_offered',90,9,null),('drag_start',1,0,null),('drop_valid',2,0,null),('session_summary',90,9,3),('replay_started',91,9,null)) fixtures(name,ms,n,c);
do $$ begin
  begin
    insert into public.telemetry_events(event_id,browser_id,game_id,mode,event_type,occurred_at)
    values ('bad','browser','practice-g','practice','first_clear',now());
    raise exception 'Practice escaped isolation';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.telemetry_events(event_id,browser_id,game_id,mode,event_type,occurred_at)
    values ('bad','browser','g','classic','invented',now());
    raise exception 'Allowlist failed';
  exception when check_violation then null;
  end;
end $$;
reset role;
