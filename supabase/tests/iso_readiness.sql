\set ON_ERROR_STOP on
begin;
insert into auth.users (id,email,email_confirmed_at) values
  ('31000000-0000-0000-0000-000000000001','audit-admin@fleetops.test',now()),
  ('31000000-0000-0000-0000-000000000002','audit-owner@fleetops.test',now()),
  ('31000000-0000-0000-0000-000000000003','audit-manager@fleetops.test',now()),
  ('31000000-0000-0000-0000-000000000004','action-manager@fleetops.test',now()),
  ('31000000-0000-0000-0000-000000000005','audit-outsider@fleetops.test',now());
insert into public.fleet_teams (name) values ('Synthetic readiness team') returning id as team \gset
insert into public.fleet_team_members (team_id,user_id,email,role)
select :'team',id,email,case when id='31000000-0000-0000-0000-000000000001' then 'admin' else 'member' end
from auth.users where id in ('31000000-0000-0000-0000-000000000001','31000000-0000-0000-0000-000000000002',
  '31000000-0000-0000-0000-000000000003','31000000-0000-0000-0000-000000000004');
select set_config('readiness.team',:'team',true),set_config('readiness.today',fleet_private.iso_today()::text,true);
set local role authenticated;
select set_config('request.jwt.claim.sub','31000000-0000-0000-0000-000000000001',true);
select set_config('readiness.roles','{"owner_id":"31000000-0000-0000-0000-000000000002","manager_id":"31000000-0000-0000-0000-000000000003"}',true);
select public.fleet_save_iso(:'team',null,null,current_setting('readiness.roles')::jsonb || jsonb_build_object(
  'kind','certificate','title','Road safety certificate','status','verified','standard','ISO 39001:2012',
  'entity','Synthetic Fleet','scope','Workshop','issuer','Synthetic issuer','certificate_number','TEST-42',
  'evidence','Verified by issuer','issue_on',current_setting('readiness.today')::date-30,'due_on',current_setting('readiness.today')::date+150
)) as certificate \gset
select public.fleet_save_iso(:'team',null,null,current_setting('readiness.roles')::jsonb || jsonb_build_object(
  'kind','audit','title','Surveillance audit','status','scheduled','certificate_id',:'certificate','audit_type','surveillance',
  'due_on',current_setting('readiness.today')::date+4
)) as audit \gset
select public.fleet_save_iso(:'team',null,null,current_setting('readiness.roles')::jsonb || jsonb_build_object(
  'kind','finding','title','Upcoming finding','status','open','certificate_id',:'certificate','audit_id',:'audit',
  'due_on',current_setting('readiness.today')::date+9,'severity','minor','notes','Confirm checklist samples'
)) as upcoming \gset
select public.fleet_save_iso(:'team',null,null,current_setting('readiness.roles')::jsonb || jsonb_build_object(
  'manager_id','31000000-0000-0000-0000-000000000004','kind','finding','title','Overdue finding','status','open',
  'certificate_id',:'certificate','audit_id',:'audit','due_on',current_setting('readiness.today')::date-1,
  'severity','major','notes','Verify workshop evidence'
)) as overdue \gset
select (public.fleet_reserve_iso_file(:'team',:'upcoming','check.txt',8,'text/plain',repeat('a',64))).id as pending \gset

select set_config('readiness.audit',:'audit',true),set_config('readiness.upcoming',:'upcoming',true),
  set_config('readiness.overdue',:'overdue',true),set_config('readiness.pending',:'pending',true);
do $$
begin
  if not exists (
    select 1 from public.fleet_iso_readiness where record_id=current_setting('readiness.upcoming')::uuid
    and due_on=current_setting('readiness.today')::date+3 and finding_due_on=current_setting('readiness.today')::date+9
    and missing_evidence and open_finding and is_open
  ) or not exists (
    select 1 from public.fleet_iso_readiness where record_id=current_setting('readiness.overdue')::uuid
    and due_on=current_setting('readiness.today')::date-1 and is_open
  ) then raise exception 'Readiness did not retain both finding and preparation deadlines or count only finished files'; end if;
  if exists (select 1 from public.fleet_iso_readiness where check_type='certificate_validity' and is_open)
    then raise exception 'Certificate valid through the audit was flagged'; end if;
end;
$$;

select set_config('request.jwt.claim.sub','31000000-0000-0000-0000-000000000005',true);
do $$
begin
  if exists(select 1 from public.fleet_iso_readiness) then raise exception 'Cross-team readiness rows were visible'; end if;
  begin
    perform fleet_private.enqueue_iso_readiness(current_date);
    raise exception 'A client account ran the scheduler';
  exception when insufficient_privilege then null; end;
end;
$$;

reset role;
select fleet_private.enqueue_iso_deadlines();
do $$
declare t uuid:=current_setting('readiness.team')::uuid;
  a uuid:=current_setting('readiness.audit')::uuid;
  today date:=current_setting('readiness.today')::date;
begin
  if fleet_private.enqueue_iso_readiness(today,t)<>5 then raise exception 'Expected three owner reminders and two manager escalations'; end if;
  if fleet_private.enqueue_iso_readiness(today,t)<>0 then raise exception 'Notices were duplicated'; end if;
  if (select count(*) from public.fleet_case_notifications where iso_id=a and event_type='iso_readiness_reminder'
    and recipient_id='31000000-0000-0000-0000-000000000002')<>3 then raise exception 'Owners did not receive reminders'; end if;
  if (select count(*) from public.fleet_case_notifications where iso_id=a and event_type='iso_readiness_overdue'
    and recipient_id in ('31000000-0000-0000-0000-000000000003','31000000-0000-0000-0000-000000000004'))<>2
    then raise exception 'Both accountable managers did not receive an escalation'; end if;
  if exists (select 1 from public.fleet_case_notifications where iso_id=current_setting('readiness.overdue')::uuid
    and event_type='iso_finding' and recipient_id='31000000-0000-0000-0000-000000000004')
    then raise exception 'Scheduled audit escalation was duplicated by the finding job'; end if;
  if fleet_private.enqueue_iso_readiness(today+2,t)<>3 then raise exception 'The one-day reminder was not delivered'; end if;
end;
$$;

-- Simulate a finished upload only in this disposable database.
update public.fleet_iso_files set committed_at=now() where id=:'pending';
set local role authenticated;
select set_config('request.jwt.claim.sub','31000000-0000-0000-0000-000000000003',true);
select public.fleet_save_iso(:'team',:'upcoming',1,(select to_jsonb(r) from public.fleet_iso_records r where id=:'upcoming') ||
  '{"status":"resolved","evidence":"QA-42 independently accepted"}');
reset role;
update public.fleet_team_members set active=false where team_id=:'team'
  and user_id in ('31000000-0000-0000-0000-000000000003','31000000-0000-0000-0000-000000000004');
do $$
declare t uuid:=current_setting('readiness.team')::uuid;
  a uuid:=current_setting('readiness.audit')::uuid;
  today date:=current_setting('readiness.today')::date;
  inserted bigint;
begin
  if exists (select 1 from public.fleet_iso_readiness where record_id=current_setting('readiness.upcoming')::uuid and is_open)
    then raise exception 'Finished upload and independent closure did not clear the action'; end if;
  inserted := fleet_private.enqueue_iso_readiness(today,t);
  if inserted<>1 or not exists (
    select 1 from public.fleet_case_notifications where iso_id=a and event_type='iso_readiness_overdue'
      and recipient_id='31000000-0000-0000-0000-000000000001'
  ) then raise exception 'Overdue action did not fall back to the administrator'; end if;
  update public.fleet_iso_records set status='cancelled' where id=a;
  if exists (select 1 from public.fleet_iso_readiness where audit_id=a) then raise exception 'Cancelled audit kept open work'; end if;
  if fleet_private.enqueue_iso_readiness(today+8,t)<>0 then raise exception 'Cancelled audit generated new notices'; end if;
end;
$$;
rollback;
