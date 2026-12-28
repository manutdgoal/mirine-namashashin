-- Apply once after the Dahlia pilot. Keep the existing assets and their IDs.
begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('mirine-v1','mirine-v1',false,5242880,array['image/webp','image/jpeg']);
alter table public.photo_assets drop constraint photo_assets_object_path_key;
create index assets_path_idx on public.photo_assets(storage_bucket,object_path);
alter table public.photo_assets add column crop_pct jsonb;
alter table public.photo_series add column legacy_member text references public.members(id),
 add column legacy_index integer unique,add column expected_count int;
update public.photo_series set legacy_member='mirine',legacy_index=0,expected_count=3 where slug='v1-dahlia-20261219';
create index archive_member_idx on public.photo_series(legacy_member,release_date desc);
create index archive_series_idx on public.photos(series_id);
create policy "v1 upload" on storage.objects for insert to authenticated
 with check(bucket_id='mirine-v1' and public.is_admin() and name ~ '^[a-f0-9]{64}[.](webp|jpg)$');
create policy "v1 inventory" on storage.objects for select to authenticated
 using(bucket_id='mirine-v1' and public.is_admin());
create policy "v1 gallery" on storage.objects for select to anon,authenticated
 using(bucket_id='mirine-v1' and exists(select 1 from public.photo_assets a
 where a.storage_bucket='mirine-v1' and a.object_path=storage.objects.name));
create function public.import_v1_batch(member_slug text,items jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare r jsonb; f jsonb; sid uuid; pid uuid; idx int; n int:=0; object_key text;
begin
 if public.is_admin() is not true then raise exception 'admin required';end if;
 if jsonb_array_length(items)>20 then raise exception 'batch too large';end if;
 perform pg_advisory_xact_lock(615023);
 for r in select value from jsonb_array_elements(items) loop
  idx:=(r->>'i')::int;
  if idx<1 or not exists(select from public.members where id=member_slug and sort_order=idx/1000)
   then raise exception 'member mismatch';end if;
  if exists(select from public.photo_series where legacy_index=idx) then continue;end if;
  insert into public.photo_series(slug,title,category,release_date,source_url,status,legacy_member,legacy_index,expected_count)
  values('archive-v1-'||idx,r->>'name',r->>'c',(r->>'date')::date,r->>'official','published',member_slug,idx,(r->>'n')::int)
  returning id into sid;
  for f in select value from jsonb_array_elements(r->'files') loop
   object_key:=f->>'path';
   if not exists(select from storage.objects o where o.bucket_id='mirine-v1' and o.name=object_key
      and (o.metadata->>'size')::int=(f->>'size')::int and o.metadata->>'mimetype'=f->>'mime')
    then raise exception 'asset missing %', object_key;end if;
   insert into public.photos(member_id,series_id,catalog_code,title,source_url,status,created_by)
   values(member_slug,sid,'v1-'||idx||'-'||(f->>'slot'),r->>'name',f->>'url','published',auth.uid()) returning id into pid;
   insert into public.photo_assets(photo_id,variant,storage_bucket,object_path,mime_type,byte_size,sha256,crop_pct)
   values(pid,'original','mirine-v1',object_key,f->>'mime',(f->>'size')::int,left(object_key,64),f->'frame');
   n:=n+1;
  end loop;
 end loop;
 return n;
end $$;
revoke all on function public.import_v1_batch(text,jsonb) from public,anon;
grant execute on function public.import_v1_batch(text,jsonb) to authenticated;
commit;
select legacy_index,title,expected_count from public.photo_series where legacy_index=0;
