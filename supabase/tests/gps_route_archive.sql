begin;

insert into auth.users (id,email,email_confirmed_at) values
  ('9a60c668-6d1f-4362-8fde-547122f72101','archive-uploader@fleetops.test',now()),
  ('9a60c668-6d1f-4362-8fde-547122f72102','archive-manager@fleetops.test',now()),
  ('9a60c668-6d1f-4362-8fde-547122f72103','archive-outsider@fleetops.test',now());

set local role authenticated;
select set_config('request.jwt.claim.sub','9a60c668-6d1f-4362-8fde-547122f72101',true);
select set_config('fleetops.archive_team',public.fleet_create_team('Synthetic route test')::text,true);
select set_config('fleetops.archive_invite',public.fleet_invite_member(current_setting('fleetops.archive_team')::uuid,'archive-manager@fleetops.test'),true);

select public.fleet_save_gps(current_setting('fleetops.archive_team')::uuid, '[
 {"vehicle":"QA-1","recorded_at":"2025-02-08T23:59:00Z","latitude":24.7,"longitude":46.60,"accuracy":11},
 {"vehicle":"QA-1","recorded_at":"2025-02-09T00:00:00Z","latitude":24.7,"longitude":46.61,"accuracy":11},
 {"vehicle":"QA-1","recorded_at":"2025-02-09T00:01:00Z","latitude":24.7,"longitude":46.62,"accuracy":12},
 {"vehicle":"QA-1","recorded_at":"2025-02-09T00:02:00Z","latitude":24.7,"longitude":46.63,"accuracy":13},
 {"vehicle":"QA-1","recorded_at":"2025-02-10T00:00:00Z","latitude":24.7,"longitude":46.64,"accuracy":14}
]');
select public.fleet_save_gps(current_setting('fleetops.archive_team')::uuid, '[
 {"vehicle":"QA-1","recorded_at":"2025-02-09T00:00:00Z","latitude":24.7,"longitude":46.61,"accuracy":5},
 {"vehicle":"QA-1","recorded_at":"2025-02-09T00:00:00Z","latitude":24.7,"longitude":46.62,"accuracy":50}
]');
select set_config('request.jwt.claim.sub','9a60c668-6d1f-4362-8fde-547122f72102',true);
select public.fleet_join_team(current_setting('fleetops.archive_invite'));
do $$
declare team uuid := current_setting('fleetops.archive_team')::uuid;
declare route jsonb := public.fleet_gps_route(team,'QA-1','2025-02-09');
begin
  if jsonb_array_length(public.fleet_read_gps(team)) <> 2 then raise exception 'Latest-fix view changed'; end if;
  if jsonb_array_length(route) <> 3 or route->0->>'accuracy' <> '5' then raise exception 'Route archive lost a fix or accepted worse accuracy'; end if;
  if jsonb_array_length(public.fleet_gps_route(team,'QA-1','2025-02-09','2025-02-09T00:01:00Z')) <> 1 then raise exception 'GPS cursor is inclusive or date scoping leaked'; end if;
  if has_table_privilege('public.fleet_gps_route_archive','insert,update,delete') then raise exception 'Direct archive write allowed'; end if;
end $$;
select set_config('request.jwt.claim.sub','9a60c668-6d1f-4362-8fde-547122f72103',true);
do $$ begin
  if public.fleet_gps_route(current_setting('fleetops.archive_team')::uuid,'QA-1','2025-02-09') <> '[]'::jsonb then
    raise exception 'Outsider can read a route';
  end if;
end $$;
set local role anon;
do $$ begin
  if has_function_privilege('public.fleet_gps_route(uuid,text,date,timestamptz)','execute') then
    raise exception 'Anonymous user can call route function';
  end if;
end $$;
rollback;
