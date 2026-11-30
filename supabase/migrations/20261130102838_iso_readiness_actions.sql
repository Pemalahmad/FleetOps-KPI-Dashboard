-- Checklist, Daily Command and the scheduler share the same evidence and due-date rules.
create view public.fleet_iso_readiness with (security_invoker=true) as
with scheduled as not materialized (
  select a.*, a.due_on-1 as prep_on
  from public.fleet_iso_records a where a.kind='audit' and a.status='scheduled'
), checks as (
  select a.team_id,a.id as audit_id,a.id as record_id,'audit_evidence'::text as check_type,
    a.owner_id,a.manager_id,a.prep_on as due_on,null::date as finding_due_on,true as requires_file,
    false as open_finding,false as certificate_review
  from scheduled a
  union all
  select a.team_id,a.id,coalesce(c.id,a.id),
    case when c.id is null then 'linked_certificate' else 'certificate_evidence' end,
    coalesce(c.owner_id,a.manager_id),coalesce(c.manager_id,a.manager_id),a.prep_on,null,c.id is not null,false,c.id is null
  from scheduled a left join public.fleet_iso_records c on c.team_id=a.team_id and c.id=a.certificate_id
  union all
  select a.team_id,a.id,c.id,'certificate_validity',c.manager_id,c.manager_id,least(c.due_on,a.prep_on),null,false,false,
    not coalesce(c.status='verified' and c.issue_on<=a.due_on and c.due_on>=a.due_on,false)
  from scheduled a join public.fleet_iso_records c on c.team_id=a.team_id and c.id=a.certificate_id
  where a.audit_type in ('surveillance','recertification')
  union all
  select a.team_id,a.id,f.id,'finding',f.owner_id,f.manager_id,least(f.due_on,a.prep_on),
    case when f.due_on>a.prep_on then f.due_on end,true,f.status<>'resolved',false
  from scheduled a join public.fleet_iso_records f on f.team_id=a.team_id and f.audit_id=a.id and f.kind='finding'
), evidence as (
  select c.*,c.requires_file and not exists (
    select 1 from public.fleet_iso_files f
    where f.team_id=c.team_id and f.iso_id=c.record_id and f.committed_at is not null
  ) as missing_evidence from checks c
)
select e.team_id,e.audit_id,a.title as audit_title,a.due_on as audit_due_on,a.audit_type,a.manager_id as audit_manager_id,
  e.record_id,r.title as record_title,e.check_type,e.owner_id,e.manager_id,e.due_on,e.finding_due_on,
  e.missing_evidence,e.open_finding,e.certificate_review,
  e.missing_evidence or e.open_finding or e.certificate_review as is_open
from evidence e
join scheduled a on a.team_id=e.team_id and a.id=e.audit_id
join public.fleet_iso_records r on r.team_id=e.team_id and r.id=e.record_id;

revoke all on public.fleet_iso_readiness from public, anon, authenticated;
grant select on public.fleet_iso_readiness to authenticated;

alter table public.fleet_case_notifications
  drop constraint fleet_notice_type,
  drop constraint fleet_notice_destination,
  add constraint fleet_notice_type check (event_type in (
    'assigned','overdue','iso_assigned','iso_renewal','iso_audit','iso_finding','iso_readiness_reminder','iso_readiness_overdue'
  )),
  add constraint fleet_notice_destination check (
    (case_id is not null and iso_id is null and event_type in ('assigned','overdue')) or
    (case_id is null and iso_id is not null and event_type in (
      'iso_assigned','iso_renewal','iso_audit','iso_finding','iso_readiness_reminder','iso_readiness_overdue'
    ))
  );

create function fleet_private.enqueue_iso_readiness(p_today date,p_team uuid default null) returns bigint
language plpgsql security definer set search_path=''
as $$
declare
  v_count bigint;
begin
  with due as (
    select r.*,r.due_on<p_today as overdue,
      case when r.due_on<p_today then 'overdue' when r.due_on<=p_today+1 then 'one-day' else 'seven-day' end as window,
      case
        when r.open_finding and r.missing_evidence then 'Open finding and missing evidence: ' || r.record_title
        when r.open_finding then 'Open finding: ' || r.record_title
        when r.check_type='finding' then 'Missing closure evidence: ' || r.record_title
        when r.check_type='audit_evidence' then 'Missing audit evidence'
        when r.check_type='certificate_evidence' then 'Missing certificate or scope evidence'
        else 'Certificate needs review'
      end as caption
    from public.fleet_iso_readiness r
    where (p_team is null or r.team_id=p_team) and r.is_open and r.due_on<=p_today+7
  )
  insert into public.fleet_case_notifications (team_id,iso_id,iso_title,recipient_id,event_type,event_key)
  select d.team_id,d.audit_id,left(d.audit_title,65) || ' · ' || left(d.caption,75) || ' · Due ' || d.due_on,
    recipient.user_id,case when d.overdue then 'iso_readiness_overdue' else 'iso_readiness_reminder' end,
    concat_ws(':','iso-readiness',d.check_type,d.record_id,d.due_on,d.window)
  from due d
  cross join lateral (
    select ranked.user_id from (
      select m.user_id,dense_rank() over (order by case
        when not d.overdue and m.user_id=d.owner_id then 1
        when m.user_id in (d.manager_id,d.audit_manager_id) then 2 else 3 end) as preference
      from public.fleet_team_members m join auth.users u on u.id=m.user_id
      where m.team_id=d.team_id and m.active and u.email_confirmed_at is not null and u.deleted_at is null
        and (u.banned_until is null or u.banned_until<=now())
        and (m.role='admin' or m.user_id in (d.manager_id,d.audit_manager_id) or (not d.overdue and m.user_id=d.owner_id))
    ) ranked where ranked.preference=1
  ) recipient
  on conflict do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke execute on function fleet_private.enqueue_iso_readiness(date,uuid) from public, anon, authenticated;
