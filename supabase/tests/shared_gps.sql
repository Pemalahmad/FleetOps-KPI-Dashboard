begin;
insert into auth.users (id,email,email_confirmed_at) values
  ('81d09ad7-7a7f-44e3-a12b-b7b16e0be491','gps-uploader@fleetops.test',now()),
  ('81d09ad7-7a7f-44e3-a12b-b7b16e0be492','gps-manager@fleetops.test',now()),
  ('81d09ad7-7a7f-44e3-a12b-b7b16e0be493','gps-outsider@fleetops.test',now());

set local role authenticated;
select set_config('request.jwt.claim.sub','81d09ad7-7a7f-44e3-a12b-b7b16e0be491',true);
select set_config('fleetops.gps_team',public.fleet_create_team('Synthetic GPS test')::text,true);
select set_config('fleetops.gps_invite',public.fleet_invite_member(current_setting('fleetops.gps_team')::uuid,'gps-manager@fleetops.test'),true);
select public.fleet_save_gps(current_setting('fleetops.gps_team')::uuid,'[
  {"vehicle":"TEST-VAN","recorded_at":"2025-01-01T00:02:00Z","latitude":24.71,"longitude":46.69,"accuracy":15},
  {"vehicle":"TEST-VAN","recorded_at":"2025-01-01T00:01:00Z","latitude":24.71,"longitude":46.68,"accuracy":18},
  {"vehicle":"TEST-VAN","recorded_at":"2025-01-01T00:00:00Z","latitude":24.71,"longitude":46.67,"accuracy":1}
]');
select public.fleet_save_gps(current_setting('fleetops.gps_team')::uuid,'[
  {"vehicle":"TEST-VAN","recorded_at":"2025-01-01T00:02:00Z","latitude":24.71,"longitude":46.69,"accuracy":8},
  {"vehicle":"TEST-VAN","recorded_at":"2025-01-01T00:00:30Z","latitude":24.71,"longitude":46.67,"accuracy":1}
]');
select set_config('request.jwt.claim.sub','81d09ad7-7a7f-44e3-a12b-b7b16e0be492',true);
select public.fleet_join_team(current_setting('fleetops.gps_invite'));
do $$
declare fixes jsonb := public.fleet_read_gps(current_setting('fleetops.gps_team')::uuid);
begin
  if jsonb_array_length(fixes) <> 2 or (fixes->0->>'accuracy')::numeric is distinct from 8
    or (fixes->1->>'longitude')::numeric is distinct from 46.68 then
    raise exception 'Shared GPS did not retain the two most recent fixes';
  end if;
  if has_table_privilege('public.fleet_gps_fixes','insert,update,delete') then raise exception 'Direct writes allowed'; end if;
end $$;

select set_config('request.jwt.claim.sub','81d09ad7-7a7f-44e3-a12b-b7b16e0be493',true);
do $$
begin
  if public.fleet_read_gps(current_setting('fleetops.gps_team')::uuid) <> '[]'::jsonb then raise exception 'Outsider can read GPS'; end if;
  begin
    perform public.fleet_save_gps(current_setting('fleetops.gps_team')::uuid,'[]');
    raise exception 'Outsider can write GPS';
  exception when insufficient_privilege then null; end;
end $$;
set local role anon;
do $$
begin
  if has_function_privilege('public.fleet_read_gps(uuid)','execute')
    or has_function_privilege('public.fleet_save_gps(uuid,jsonb)','execute') then
    raise exception 'Anonymous GPS access';
  end if;
end $$;
rollback;
