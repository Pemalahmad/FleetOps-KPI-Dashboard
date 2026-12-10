create table public.fleet_gps_fixes (
  team_id uuid not null references public.fleet_teams(id) on delete cascade,
  vehicle text not null check (char_length(vehicle) between 1 and 120),
  recorded_at timestamptz not null check (isfinite(recorded_at)),
  latitude double precision not null check (latitude between -85.05112878 and 85.05112878),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy double precision check (accuracy > 0 and accuracy < 'Infinity'::double precision),
  primary key (team_id, vehicle, recorded_at)
);

alter table public.fleet_gps_fixes enable row level security;
revoke all on public.fleet_gps_fixes from public, anon, authenticated;
grant select on public.fleet_gps_fixes to authenticated;
create policy fleet_gps_read on public.fleet_gps_fixes for select to authenticated
  using (fleet_private.team_role(team_id) is not null);

create function fleet_private.save_gps(p_team uuid, p_fixes jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Serialize imports for a team so concurrent uploads keep the same two newest fixes.
  if fleet_private.team_role(p_team) is null then
    raise exception 'Fleet team access required' using errcode = '42501';
  end if;
  perform 1 from public.fleet_teams where id = p_team for update;
  if p_fixes is null or jsonb_typeof(p_fixes) <> 'array'
    or jsonb_array_length(p_fixes) not between 1 and 2000 then
    raise exception 'Upload between 1 and 2000 fixes per batch';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_fixes) as x(recorded_at timestamptz)
    where x.recorded_at > now() + interval '5 minutes') then
    raise exception 'A fix is dated in the future';
  end if;

  insert into public.fleet_gps_fixes as known (team_id, vehicle, recorded_at, latitude, longitude, accuracy)
  select distinct on (vehicle, recorded_at) p_team, vehicle, recorded_at, latitude, longitude, accuracy
  from jsonb_to_recordset(p_fixes) as x(vehicle text, recorded_at timestamptz, latitude double precision,
    longitude double precision, accuracy double precision)
  order by vehicle, recorded_at, accuracy nulls last, latitude, longitude
  on conflict (team_id, vehicle, recorded_at) do update
    set latitude = excluded.latitude, longitude = excluded.longitude, accuracy = excluded.accuracy
    where excluded.accuracy < known.accuracy or (known.accuracy is null and excluded.accuracy is not null);

  if (select count(distinct vehicle) from public.fleet_gps_fixes where team_id = p_team) > 1000 then
    raise exception 'Shared Fleet Map supports up to 1000 vehicles per team';
  end if;

  delete from public.fleet_gps_fixes as fix using (
    select vehicle, recorded_at, row_number() over (partition by vehicle order by recorded_at desc) as position
    from public.fleet_gps_fixes where team_id = p_team
  ) ranked
  where ranked.position > 2 and fix.team_id = p_team and fix.vehicle = ranked.vehicle
    and fix.recorded_at = ranked.recorded_at;
end;
$$;

create function public.fleet_save_gps(p_team uuid, p_fixes jsonb) returns void
language sql set search_path = '' as $$ select fleet_private.save_gps(p_team, p_fixes) $$;

create function public.fleet_read_gps(p_team uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('vehicle', vehicle, 'recordedAt', extract(epoch from recorded_at) * 1000,
    'latitude', latitude, 'longitude', longitude, 'accuracy', accuracy, 'source', 'Shared GPS import')
    order by vehicle, recorded_at desc), '[]'::jsonb)
  from public.fleet_gps_fixes where team_id = p_team
$$;

revoke execute on function fleet_private.save_gps(uuid,jsonb), public.fleet_save_gps(uuid,jsonb),
  public.fleet_read_gps(uuid) from public, anon, authenticated;
grant execute on function fleet_private.save_gps(uuid,jsonb), public.fleet_save_gps(uuid,jsonb),
  public.fleet_read_gps(uuid) to authenticated;
