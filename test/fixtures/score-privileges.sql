-- Run with psql against a disposable PostgreSQL database after both migrations.
-- Every test write is rolled back, including duplicate retries.
begin;
set local role anon;
insert into public.leaderboard_entries(game_id,player_name,score) values ('retention-fixture','QA',30);
insert into public.leaderboard_entries_v2(game_id,player_name,score) values ('retention-fixture','QA',50);
insert into public.leaderboard_entries_v2(game_id,player_name,score) values ('retention-fixture','QA',90) on conflict(game_id) do nothing;
insert into public.telemetry_events(event_id,browser_id,event_type,occurred_at)
values ('retention-fixture:visit','fixture-browser','visit',now());
do $$ begin
  if (select score from public.leaderboard_entries where game_id='retention-fixture') <> 30
    or (select score from public.leaderboard_entries_v2 where game_id='retention-fixture') <> 50 then
    raise exception 'rank isolation failed';
  end if;
  if has_table_privilege(current_user,'public.telemetry_events','SELECT') then raise exception 'anonymous event reads enabled'; end if;
end $$;
reset role;
rollback;
