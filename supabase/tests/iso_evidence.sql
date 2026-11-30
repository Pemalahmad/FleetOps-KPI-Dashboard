\set ON_ERROR_STOP on

-- Run in a disposable database. Storage API behavior is tested separately against the hosted bucket.
begin;
insert into auth.users (id,email,email_confirmed_at) values
  ('21000000-0000-0000-0000-000000000001','evidence-admin@fleetops.test',now()),
  ('21000000-0000-0000-0000-000000000002','evidence-owner@fleetops.test',now()),
  ('21000000-0000-0000-0000-000000000003','evidence-outsider@fleetops.test',now());
set local role authenticated;
select set_config('request.jwt.claim.sub','21000000-0000-0000-0000-000000000001',true);
select public.fleet_create_team('ISO evidence test') as team_id \gset
select public.fleet_invite_member(:'team_id','evidence-owner@fleetops.test') as invite \gset
select set_config('request.jwt.claim.sub','21000000-0000-0000-0000-000000000002',true);
select public.fleet_join_team(:'invite');
select set_config('request.jwt.claim.sub','21000000-0000-0000-0000-000000000001',true);
select set_config('fleetops.test_roles',jsonb_build_object(
  'owner_id','21000000-0000-0000-0000-000000000002','manager_id','21000000-0000-0000-0000-000000000001')::text,true);
select public.fleet_save_iso(:'team_id',null,null,current_setting('fleetops.test_roles')::jsonb ||
  '{"kind":"certificate","title":"Certificate","status":"planned","standard":"ISO 39001:2012","entity":"Fleet","scope":"Maintenance"}'
) as cert_id \gset
select public.fleet_save_iso(:'team_id',null,null,current_setting('fleetops.test_roles')::jsonb || jsonb_build_object(
  'kind','audit','title','Audit','status','scheduled','certificate_id',:'cert_id','audit_type','surveillance',
  'due_on',current_date
)) as audit_id \gset
select public.fleet_save_iso(:'team_id',null,null,current_setting('fleetops.test_roles')::jsonb || jsonb_build_object(
  'kind','finding','title','Finding','status','open','certificate_id',:'cert_id','audit_id',:'audit_id',
  'severity','major','due_on',current_date,'notes','Correct the inspection log'
)) as finding_id \gset
select public.fleet_save_iso(:'team_id',:'finding_id',1,
  (select to_jsonb(r) from public.fleet_iso_records r where id=:'finding_id') ||
  '{"status":"resolved","evidence":"Independently verified sample QA-52"}'
);
select set_config('fleetops.test_team',:'team_id',true),set_config('fleetops.test_audit',:'audit_id',true);

do $$
declare
  v_team uuid := current_setting('fleetops.test_team')::uuid;
  v_audit uuid := current_setting('fleetops.test_audit')::uuid;
  v_file public.fleet_iso_files;
  v_duplicate public.fleet_iso_files;
begin
  v_file := public.fleet_reserve_iso_file(v_team,v_audit,'audit notes.txt',12,'text/plain',repeat('a',64));
  v_duplicate := public.fleet_reserve_iso_file(v_team,v_audit,'audit notes.txt',12,'text/plain',repeat('a',64));
  if v_file.id is distinct from v_duplicate.id then raise exception 'Retry produced another reservation'; end if;
  if v_file.storage_path is distinct from v_team::text || '/' || v_audit::text || '/' || v_file.id::text then
    raise exception 'Unexpected evidence storage path';
  end if;
  perform set_config('fleetops.test_file',v_file.id::text,true);
  perform set_config('fleetops.test_path',v_file.storage_path,true);
  begin
    perform public.fleet_commit_iso_file(v_team,v_file.id);
  exception when raise_exception then
    if sqlerrm <> 'The stored file is missing or does not match the upload.' then raise; end if;
  end;
  if exists (select 1 from public.fleet_iso_files where id=v_file.id and committed_at is not null) then
    raise exception 'Missing Storage bytes were accepted';
  end if;
  if jsonb_array_length(public.fleet_iso_audit_pack(v_team,v_audit)->'files') <> 0 then
    raise exception 'Audit pack included unfinished evidence';
  end if;

  begin
    perform public.fleet_reserve_iso_file(v_team,v_audit,'../audit.txt',12,'text/plain',repeat('c',64));
    raise exception 'Unsafe filename accepted';
  exception when check_violation then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub','21000000-0000-0000-0000-000000000002',true);
do $$
begin
  if exists(select 1 from public.fleet_iso_files where id=current_setting('fleetops.test_file')::uuid) then
    raise exception 'Another member could read a pending reservation';
  end if;
  begin
    perform public.fleet_iso_audit_pack(current_setting('fleetops.test_team')::uuid,current_setting('fleetops.test_audit')::uuid);
    raise exception 'Record owner had manager export permissions';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;
-- Test fixture only. Production uploads and deletions use the Storage API.
insert into storage.objects (bucket_id,name,metadata) values
  ('fleet-iso-evidence',current_setting('fleetops.test_path'),'{"size":12,"mimetype":"text/plain"}');
insert into public.fleet_iso_events (team_id,iso_id,actor,action,snapshot)
select r.team_id,r.id,'evidence-admin@fleetops.test','updated',to_jsonb(r)
from public.fleet_iso_records r cross join generate_series(1,55) where r.id=:'finding_id';

set local role authenticated;
select set_config('request.jwt.claim.sub','21000000-0000-0000-0000-000000000001',true);
do $$
declare
  v_team uuid := current_setting('fleetops.test_team')::uuid;
  v_audit uuid := current_setting('fleetops.test_audit')::uuid;
  v_id uuid := current_setting('fleetops.test_file')::uuid;
  v_file public.fleet_iso_files := public.fleet_commit_iso_file(v_team,v_id);
  v_pack jsonb := public.fleet_iso_audit_pack(v_team,v_audit);
begin
  if v_file.committed_at is null or (public.fleet_commit_iso_file(v_team,v_id)).committed_at is distinct from v_file.committed_at then
    raise exception 'Commit missing or changed by retry';
  end if;
  if jsonb_array_length(v_pack->'files') <> 1 or v_pack#>>'{files,0,id}' is distinct from v_id::text
    or jsonb_array_length(v_pack->'history') <> 59 or (v_pack#>>'{findings,0,status}') is distinct from 'resolved'
    or not (v_pack->'history' @> '[{"action":"resolved","snapshot":{"evidence":"Independently verified sample QA-52"}}]')
  then raise exception 'Pack is missing evidence, findings or historical closure'; end if;
end;
$$;
select set_config('request.jwt.claim.sub','21000000-0000-0000-0000-000000000003',true);
do $$
begin
  if exists (select 1 from public.fleet_iso_files) then raise exception 'Another team could read evidence metadata'; end if;
  begin
    perform public.fleet_iso_audit_pack(current_setting('fleetops.test_team')::uuid,current_setting('fleetops.test_audit')::uuid);
    raise exception 'Another team could export the pack';
  exception when insufficient_privilege then null;
  end;
end;
$$;
rollback;
