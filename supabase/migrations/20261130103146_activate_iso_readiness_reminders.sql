-- Extend the existing ISO job to deliver readiness reminders and escalations.
create or replace function fleet_private.enqueue_iso_deadlines() returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_today date := fleet_private.iso_today();
  v_count bigint;
begin
  with escalated as (
    update public.fleet_iso_records set escalated_at=now()
    where kind='finding' and status in ('open','in_progress') and due_on<v_today and escalated_at is null
    returning *
  )
  insert into public.fleet_iso_events (team_id,iso_id,actor,action,snapshot)
    select team_id,id,'FleetOps','escalated',to_jsonb(escalated) from escalated;

  with upcoming as (
    select id,team_id,title,owner_id,manager_id,due_on,audit_id,
      case
        when kind='certificate' and status in ('verified','pending_verification') and due_on<=v_today+90 then 'iso_renewal'
        when kind='audit' and status='scheduled' and due_on<=v_today+30 then 'iso_audit'
        when kind='finding' and status in ('open','in_progress') and due_on<v_today then 'iso_finding'
      end as notice,
      case when due_on<v_today then 'overdue' when due_on=v_today then 'today'
           when due_on<=v_today+30 then '30' when due_on<=v_today+60 then '60' else '90' end as window
    from public.fleet_iso_records where due_on<=v_today+90
  )
  insert into public.fleet_case_notifications (team_id,iso_id,iso_title,recipient_id,event_type,event_key)
    select r.team_id,r.id,r.title,m.user_id,r.notice,r.notice || ':' || r.due_on || ':' || r.window
    from upcoming r join public.fleet_team_members m on m.team_id=r.team_id and m.active and m.user_id in (r.owner_id,r.manager_id)
    where r.notice is not null
      -- The readiness queue escalates scheduled-audit findings to managers.
      and (r.notice<>'iso_finding' or m.user_id=r.owner_id and m.user_id<>r.manager_id or not exists (
        select 1 from public.fleet_iso_records a where a.team_id=r.team_id and a.id=r.audit_id and a.status='scheduled'
      ))
    on conflict do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

select cron.schedule('fleetops-iso-certification','*/5 * * * *',
  'select fleet_private.enqueue_iso_deadlines(), fleet_private.enqueue_iso_readiness(fleet_private.iso_today());');
