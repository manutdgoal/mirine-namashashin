-- Mirine V2, after 0004. Run as one transaction.
begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('mirine-community','mirine-community',false,3145728,array['image/webp'])
on conflict(id) do nothing;

-- Only the RPC may set the submission payload and its immutable target.
revoke insert on public.submissions from authenticated;
revoke insert(user_id,submission_type,member_id,photo_id,payload,asset_path) on public.submissions from authenticated;
create unique index if not exists community_path on public.submissions(asset_path)
 where payload->>'v'='4';
drop policy if exists "mirine submit" on storage.objects;
create or replace function public.mirine_can_upload() returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and
 (select count(*) from storage.objects where bucket_id='mirine-community'
 and name like auth.uid()::text||'/%' and created_at>now()-interval '24 hours')<20
 and (select count(*) from public.submissions where user_id=auth.uid() and status='pending')<20
$$;
revoke all on function public.mirine_can_upload() from public,anon;
grant execute on function public.mirine_can_upload() to authenticated;
create policy "mirine submit" on storage.objects for insert to authenticated
 with check(bucket_id='mirine-community' and (
 (name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}[.]webp$' and split_part(name,'/',1)=auth.uid()::text and public.mirine_can_upload())
 or (name ~ '^approved/[a-f0-9-]{36}-[a-f0-9]{64}[.]webp$' and public.is_admin())));
drop policy if exists "mirine private" on storage.objects;
create policy "mirine private" on storage.objects for select to authenticated using
 (bucket_id='mirine-community' and (public.is_admin() or split_part(name,'/',1)=auth.uid()::text));
drop policy if exists "mirine released" on storage.objects;
create policy "mirine released" on storage.objects for select to anon,authenticated using
 (bucket_id='mirine-community' and name like 'approved/%' and exists
 (select 1 from public.photo_assets a join public.photos p on p.id=a.photo_id where
 a.storage_bucket='mirine-community' and a.object_path=storage.objects.name and p.status='published'));

create or replace function public.mirine_submit(idx integer,pos integer,path text,credit text,description text)
returns uuid language plpgsql security definer set search_path='' as $$
declare s public.photo_series%rowtype; pid uuid; result uuid; uid uuid:=auth.uid();
begin
 if uid is null or path is null or path !~ ('^'||uid::text||'/[a-f0-9-]{36}[.]webp$')
 or not exists(select from storage.objects o where o.bucket_id='mirine-community' and o.name=path
 and o.metadata->>'mimetype'='image/webp' and (o.metadata->>'size')::int between 1 and 3145728)
 then raise exception 'missing upload'; end if;
 if coalesce(length(btrim(credit)),0) not between 1 and 30 or length(description)>500 then raise exception 'invalid credit'; end if;
 select * into s from public.photo_series where legacy_index=idx and status='published';
 if s.id is null or pos is null or pos<0 or pos>=coalesce(s.expected_count,0) then raise exception 'invalid slot';end if;
 perform pg_advisory_xact_lock(hashtext(uid::text));
 if (select count(*) from public.submissions where user_id=uid and status='pending')>=20 then raise exception 'pending limit';end if;
 if exists(select from public.submissions where user_id=uid and status='pending' and payload->>'key'=idx||'-'||pos)
 then raise exception 'already pending';end if;
 select id into pid from public.photos where series_id=s.id and catalog_code=case when idx=0 then 'mirine-000-' else 'v1-'||idx||'-' end||pos;
 insert into public.submissions(user_id,submission_type,member_id,photo_id,payload,asset_path)
 values(uid,case when pid is null then 'new_photo' else 'photo_correction' end,s.legacy_member,pid,
 jsonb_build_object('v',4,'key',idx||'-'||pos,'credit',btrim(credit),'description',description,
 'previous',(select object_path from public.photo_assets where photo_id=pid and variant='original')),path)
 returning id into result;
 return result;
end $$;

create or replace function public.mirine_review(ticket uuid,decision text,feedback text,checksum text)
returns void language plpgsql security definer set search_path='' as $$
declare r public.submissions%rowtype; s public.photo_series%rowtype; idx integer; pos integer;
 pid uuid; code text; dest text; bytes integer;
begin
 if public.is_admin() is not true then raise exception 'admin required';end if;
 if decision is null or decision not in ('approved','rejected','needs_changes') or length(feedback)>500
 or (decision<>'approved' and coalesce(length(btrim(feedback)),0)=0) then raise exception 'invalid decision';end if;
 select * into r from public.submissions where id=ticket and status='pending' and payload->>'v'='4' for update;
 if not found then raise exception 'not pending';end if;
 if decision='approved' then
  idx:=split_part(r.payload->>'key','-',1)::int;pos:=split_part(r.payload->>'key','-',2)::int;
  select * into s from public.photo_series where legacy_index=idx and status='published' for update;
  if s.id is null or s.legacy_member is distinct from r.member_id or pos<0 or pos>=s.expected_count then raise exception 'invalid slot';end if;
  code:=case when idx=0 then 'mirine-000-' else 'v1-'||idx||'-' end||pos;
  select id into pid from public.photos where catalog_code=code and series_id=s.id;
  if pid is distinct from r.photo_id or (select object_path from public.photo_assets where photo_id=pid and variant='original')
    is distinct from (r.payload->>'previous') then raise exception 'slot changed';end if;
  if checksum is null or checksum !~ '^[a-f0-9]{64}$' then raise exception 'invalid hash';end if;
  dest:='approved/'||ticket||'-'||checksum||'.webp';
  select (o.metadata->>'size')::integer into bytes from storage.objects o where o.bucket_id='mirine-community'
    and o.name=dest and o.metadata->>'mimetype'='image/webp';
  if bytes is null or bytes not between 1 and 3145728 then raise exception 'missing approved copy';end if;
  if pid is null then
   insert into public.photos(member_id,series_id,catalog_code,title,status)
   values(s.legacy_member,s.id,code,s.title,'published') returning id into pid;
  end if;
  insert into public.photo_assets(photo_id,variant,storage_bucket,object_path,mime_type,byte_size,sha256)
  values(pid,'original','mirine-community',dest,'image/webp',bytes,checksum)
  on conflict(photo_id,variant) do update set storage_bucket=excluded.storage_bucket,object_path=excluded.object_path,
   mime_type=excluded.mime_type,byte_size=excluded.byte_size,sha256=excluded.sha256,crop_pct=null,width=null,height=null;
 end if;
 update public.submissions set status=decision::public.submission_status,reviewer_id=auth.uid(),reviewer_note=feedback,
 reviewed_at=now(),updated_at=now(),photo_id=coalesce(pid,photo_id) where id=ticket;
 insert into public.moderation_logs(submission_id,actor_id,action,note) values(ticket,auth.uid(),decision,feedback);
end $$;

create or replace function public.mirine_publications()
returns table(slot text,credit text,author text) language sql stable security definer set search_path='' as $$
 select r.payload->>'key',r.payload->>'credit',min(r.id::text) over(partition by r.user_id)
 from public.submissions r join public.photos p on p.id=r.photo_id join public.photo_assets a on a.photo_id=p.id
 where r.status='approved' and r.payload->>'v'='4' and p.status='published' and a.variant='original'
 and a.storage_bucket='mirine-community' and a.object_path='approved/'||r.id||'-'||a.sha256||'.webp'
 order by r.reviewed_at desc,r.id
$$;
revoke all on function public.mirine_submit(integer,integer,text,text,text),public.mirine_review(uuid,text,text,text) from public,anon;
grant execute on function public.mirine_submit(integer,integer,text,text,text),public.mirine_review(uuid,text,text,text) to authenticated;
grant execute on function public.mirine_publications() to anon,authenticated;
notify pgrst,'reload schema';
commit;
select 'Mirine Phase 4 ready' as result;
