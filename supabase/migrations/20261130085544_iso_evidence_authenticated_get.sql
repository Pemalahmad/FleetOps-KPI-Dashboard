-- Hosted Storage downloads can arrive without the operation marker.
-- Its HTTP method still distinguishes file reads from signing, listing and mutations.
alter policy fleet_iso_storage_read on storage.objects using (
  bucket_id='fleet-iso-evidence'
  and current_setting('request.method',true)='GET'
  and exists (select 1 from public.fleet_iso_files f where f.storage_path=name)
);
