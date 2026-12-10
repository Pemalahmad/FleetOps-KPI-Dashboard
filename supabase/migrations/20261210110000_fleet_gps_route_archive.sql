-- Copy each accepted position before the latest-fix table trims its working set.
create table public.fleet_gps_route_archive (
  team_id uuid not null references public.fleet_teams(id) on delete cascade,
  vehicle text not null,
  recorded_at timestamptz not null,
  latitude double precision not null,
  longitude double precision not null,
  accuracy double precision,
  primary key (team_id, vehicle, recorded_at)
);

alter table public.fleet_gps_route_archive enable row level security;
revoke all on public.fleet_gps_route_archive from public, anon, authenticated;
grant select on public.fleet_gps_route_archive to authenticated;
create policy fleet_gps_archive_read on public.fleet_gps_route_archive for select to authenticated
  using (fleet_private.team_role(team_id) is not null);

create function fleet_private.archive_gps_fix() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.fleet_gps_route_archive as recorded (team_id, vehicle, recorded_at, latitude, longitude, accuracy)
  values (new.team_id, new.vehicle, new.recorded_at, new.latitude, new.longitude, new.accuracy)
  on conflict (team_id, vehicle, recorded_at) do update
    set latitude = excluded.latitude, longitude = excluded.longitude, accuracy = excluded.accuracy
    where excluded.accuracy < recorded.accuracy or (recorded.accuracy is null and excluded.accuracy is not null);
  return new;
end;
$$;

revoke execute on function fleet_private.archive_gps_fix() from public, anon, authenticated;
create trigger fleet_archive_gps after insert or update on public.fleet_gps_fixes
  for each row execute function fleet_private.archive_gps_fix();

insert into public.fleet_gps_route_archive (team_id, vehicle, recorded_at, latitude, longitude, accuracy)
  select team_id, vehicle, recorded_at, latitude, longitude, accuracy from public.fleet_gps_fixes
  on conflict do nothing;

create function public.fleet_gps_route(p_team uuid, p_vehicle text, p_date date, p_after timestamptz default null)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('vehicle', fixes.vehicle,
     'recordedAt', extract(epoch from fixes.recorded_at) * 1000, 'cursor', fixes.recorded_at,
     'latitude', fixes.latitude, 'longitude', fixes.longitude, 'accuracy', fixes.accuracy,
     'source', 'Archived GPS fix') order by fixes.recorded_at), '[]'::jsonb)
  from (
    select vehicle, recorded_at, latitude, longitude, accuracy
    from public.fleet_gps_route_archive
    where team_id = p_team and vehicle = p_vehicle
      and recorded_at >= p_date::timestamp at time zone 'UTC'
      and recorded_at < (p_date + 1)::timestamp at time zone 'UTC'
      and (p_after is null or recorded_at > p_after)
    order by recorded_at limit 500
  ) fixes
$$;

revoke execute on function public.fleet_gps_route(uuid,text,date,timestamptz) from public, anon, authenticated;
grant execute on function public.fleet_gps_route(uuid,text,date,timestamptz) to authenticated;
