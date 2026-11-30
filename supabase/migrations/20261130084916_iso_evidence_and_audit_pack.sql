insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('fleet-iso-evidence','fleet-iso-evidence',false,15728640,array[
  'application/pdf','image/jpeg','image/png','image/webp','text/plain','text/csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
]);

create table public.fleet_iso_files (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null,
  iso_id uuid not null,
  storage_path text generated always as (team_id::text || '/' || iso_id::text || '/' || id::text) stored unique,
  display_name text not null check (
    char_length(display_name) between 1 and 120 and display_name !~ '[[:cntrl:]/\\:*?"<>|]'
  ),
  size_bytes integer not null check (size_bytes between 1 and 15728640),
  mime_type text not null check (mime_type in (
    'application/pdf','image/jpeg','image/png','image/webp','text/plain','text/csv',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  )),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  uploaded_by uuid not null,
  uploader_email text not null,
  committed_at timestamptz,
  unique (team_id,iso_id,uploaded_by,display_name,sha256),
  foreign key (team_id,iso_id) references public.fleet_iso_records(team_id,id),
  foreign key (team_id,uploaded_by) references public.fleet_team_members(team_id,user_id)
);

alter table public.fleet_iso_files enable row level security;
revoke all on public.fleet_iso_files from public, anon, authenticated;
grant select on public.fleet_iso_files to authenticated;
create policy fleet_iso_files_read on public.fleet_iso_files for select to authenticated
  using (
    (committed_at is not null or uploaded_by = (select auth.uid()))
    and fleet_private.team_role(team_id) is not null
  );

-- File policies rely on the metadata table's active membership check.
create policy fleet_iso_storage_read on storage.objects for select to authenticated
  using (bucket_id='fleet-iso-evidence' and storage.allow_only_operation('object.get_authenticated') and exists (
    select 1 from public.fleet_iso_files f where f.storage_path=name
  ));
create policy fleet_iso_storage_upload on storage.objects for insert to authenticated
  with check (bucket_id='fleet-iso-evidence' and storage.allow_only_operation('object.upload') and exists (
    select 1 from public.fleet_iso_files f where f.storage_path=name
      and f.committed_at is null and f.uploaded_by=(select auth.uid())
  ));

create function fleet_private.reserve_iso_file(
  p_team uuid,p_iso uuid,p_name text,p_size integer,p_mime text,p_hash text
) returns public.fleet_iso_files
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text := fleet_private.team_role(p_team);
  v_file public.fleet_iso_files;
begin
  if v_role is null or not exists (
    select 1 from public.fleet_iso_records r where r.team_id=p_team and r.id=p_iso
      and (v_role='admin' or v_actor in (r.created_by,r.owner_id,r.manager_id))
  ) then raise exception 'Record editor access is required.' using errcode='42501'; end if;
  if p_name is null or p_mime is null or p_size is null or p_hash is null or
    lower(coalesce(substring(p_name from '\.([[:alnum:]]+)$'),'')) <> all (
      case p_mime
        when 'application/pdf' then array['pdf']
        when 'image/jpeg' then array['jpg','jpeg']
        when 'image/png' then array['png']
        when 'image/webp' then array['webp']
        when 'text/plain' then array['txt']
        when 'text/csv' then array['csv']
        when 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' then array['docx']
        when 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' then array['xlsx']
        else array['']
      end
    )
  then raise exception 'Unsupported evidence filename or format.'; end if;

  insert into public.fleet_iso_files (team_id,iso_id,display_name,size_bytes,mime_type,sha256,uploaded_by,uploader_email)
  values (p_team,p_iso,p_name,p_size,p_mime,p_hash,v_actor,fleet_private.verified_email())
  on conflict (team_id,iso_id,uploaded_by,display_name,sha256) do nothing
  returning * into v_file;
  if not found then
    select * into strict v_file from public.fleet_iso_files
    where team_id=p_team and iso_id=p_iso and uploaded_by=v_actor and display_name=p_name and sha256=p_hash;
    if v_file.size_bytes <> p_size or v_file.mime_type <> p_mime then
      raise exception 'The file details do not match the existing upload.';
    end if;
  end if;
  return v_file;
end;
$$;

create function fleet_private.commit_iso_file(p_team uuid,p_file uuid) returns public.fleet_iso_files
language plpgsql security definer set search_path = ''
as $$
declare
  v_file public.fleet_iso_files;
begin
  if fleet_private.team_role(p_team) is null then
    raise exception 'Team membership is required.' using errcode='42501';
  end if;
  select * into v_file from public.fleet_iso_files
    where team_id=p_team and id=p_file and uploaded_by=auth.uid() for update;
  if not found then raise exception 'Upload is unavailable.' using errcode='42501'; end if;
  if v_file.committed_at is not null then return v_file; end if;
  if not exists (
    select 1 from storage.objects o where o.bucket_id='fleet-iso-evidence' and o.name=v_file.storage_path
      and (o.metadata->>'size')::bigint=v_file.size_bytes and o.metadata->>'mimetype'=v_file.mime_type
  ) then raise exception 'The stored file is missing or does not match the upload.'; end if;
  update public.fleet_iso_files set committed_at=clock_timestamp() where id=p_file returning * into v_file;
  return v_file;
end;
$$;

create function fleet_private.iso_audit_pack(p_team uuid,p_audit uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_role text := fleet_private.team_role(p_team);
  v_actor uuid := auth.uid();
  v_audit public.fleet_iso_records;
  v_certificate public.fleet_iso_records;
begin
  select * into v_audit from public.fleet_iso_records where team_id=p_team and id=p_audit and kind='audit';
  select * into v_certificate from public.fleet_iso_records where team_id=p_team and id=v_audit.certificate_id;
  if v_role is null or v_audit.id is null
    or (v_role <> 'admin' and v_actor not in (v_audit.manager_id,v_certificate.manager_id))
  then raise exception 'Audit pack export requires the accountable manager or a team administrator.' using errcode='42501'; end if;

  return (
    with findings as (
      select * from public.fleet_iso_records where team_id=p_team and audit_id=p_audit and kind='finding'
    ), scope as (
      select id from findings union all select v_audit.id union all select v_certificate.id
    ), owners as (
      select owner_id as id from findings union select manager_id from findings
      union select v_audit.owner_id union select v_audit.manager_id
      union select v_certificate.owner_id union select v_certificate.manager_id
    )
    select jsonb_build_object(
      'version',1,'exported_at',statement_timestamp(),'exported_by',fleet_private.verified_email(),
      'team',(select jsonb_build_object('id',t.id,'name',t.name) from public.fleet_teams t where t.id=p_team),
      'certificate',to_jsonb(v_certificate),'audit',to_jsonb(v_audit),
      'findings',coalesce((select jsonb_agg(f order by f.due_on,f.id) from findings f),'[]'::jsonb),
      'history',coalesce((
        select jsonb_agg(e order by e.id) from public.fleet_iso_events e join scope s on s.id=e.iso_id where e.team_id=p_team
      ),'[]'::jsonb),
      'files',coalesce((
        select jsonb_agg(f order by f.committed_at,f.id) from public.fleet_iso_files f join scope s on s.id=f.iso_id
        where f.team_id=p_team and f.committed_at is not null
      ),'[]'::jsonb),
      'people',coalesce((
        select jsonb_object_agg(m.user_id,m.email) from public.fleet_team_members m join owners o on o.id=m.user_id
        where m.team_id=p_team
      ),'{}'::jsonb)
    )
  );
end;
$$;

create function public.fleet_reserve_iso_file(p_team uuid,p_iso uuid,p_name text,p_size integer,p_mime text,p_hash text)
returns public.fleet_iso_files language sql set search_path = ''
as $$ select fleet_private.reserve_iso_file(p_team,p_iso,p_name,p_size,p_mime,p_hash); $$;

create function public.fleet_commit_iso_file(p_team uuid,p_file uuid)
returns public.fleet_iso_files language sql set search_path = ''
as $$ select fleet_private.commit_iso_file(p_team,p_file); $$;

create function public.fleet_iso_audit_pack(p_team uuid,p_audit uuid)
returns jsonb language sql stable set search_path = ''
as $$ select fleet_private.iso_audit_pack(p_team,p_audit); $$;

revoke execute on function
  fleet_private.reserve_iso_file(uuid,uuid,text,integer,text,text),
  fleet_private.commit_iso_file(uuid,uuid), fleet_private.iso_audit_pack(uuid,uuid),
  public.fleet_reserve_iso_file(uuid,uuid,text,integer,text,text),
  public.fleet_commit_iso_file(uuid,uuid), public.fleet_iso_audit_pack(uuid,uuid)
  from public, anon, authenticated;
grant execute on function
  fleet_private.reserve_iso_file(uuid,uuid,text,integer,text,text),
  fleet_private.commit_iso_file(uuid,uuid), fleet_private.iso_audit_pack(uuid,uuid),
  public.fleet_reserve_iso_file(uuid,uuid,text,integer,text,text),
  public.fleet_commit_iso_file(uuid,uuid), public.fleet_iso_audit_pack(uuid,uuid)
  to authenticated;
