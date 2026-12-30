-- Mirine V2 after 0006. Existing rows and storage objects are retained.
begin;
alter table public.photo_series add column if not exists edit_revision integer not null default 0;
create table if not exists public.mirine_series_history(
 series_id uuid not null references public.photo_series(id),
 revision integer not null, actor uuid references auth.users(id) on delete set null,
 changed_at timestamptz not null default now(), previous jsonb not null, current_value jsonb not null,
 primary key(series_id,revision)
);
alter table public.mirine_series_history enable row level security;
revoke all on public.mirine_series_history from public,anon,authenticated;

create or replace function public.mirine_catalog_changes() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('i',legacy_index,'hidden',status='archived',
   'name',case when status='published' then title end,
   'date',case when status='published' then release_date end) order by legacy_index),'[]'::jsonb)
 from public.photo_series where legacy_index is not null and edit_revision>0 and status in ('published','archived')
$$;
revoke all on function public.mirine_catalog_changes() from public;
grant execute on function public.mirine_catalog_changes() to anon,authenticated;

create or replace function public.mirine_manage_list(person text, keyword text, hidden boolean, page_no integer)
returns table(idx integer, label text, released date, quantity integer, rev integer)
language plpgsql stable security definer set search_path='' as $$
begin
 if public.is_admin() is not true then raise exception 'admin required';end if;
 if page_no is null or page_no not between 0 and 10000 or length(keyword)>100 then raise exception 'invalid query';end if;
 return query select s.legacy_index,s.title,s.release_date,s.expected_count,s.edit_revision
 from public.photo_series s where s.legacy_member=person and s.legacy_index is not null
 and ((hidden and s.status='archived' and s.edit_revision>0) or (not hidden and s.status='published'))
 and strpos(lower(s.title||' '||coalesce(to_char(s.release_date,'YYYY-MM-DD'),'')),lower(btrim(keyword)))>0
 order by s.release_date desc nulls last,s.legacy_index desc limit 11 offset page_no*10;
end $$;
revoke all on function public.mirine_manage_list(text,text,boolean,integer) from public,anon;
grant execute on function public.mirine_manage_list(text,text,boolean,integer) to authenticated;

create or replace function public.mirine_manage_series(idx integer, rev integer, operation text, label text, released date)
returns integer language plpgsql security definer set search_path='' as $$
declare s public.photo_series%rowtype; changed public.photo_series%rowtype;
begin
 if public.is_admin() is not true then raise exception 'admin required';end if;
 perform pg_advisory_xact_lock(615023);
 select * into s from public.photo_series where legacy_index=idx for update;
 if not found or s.edit_revision is distinct from rev then raise exception 'stale series';end if;
 if operation is null or operation not in ('edit','archive','restore')
 or (operation='restore' and (s.status<>'archived' or rev=0))
 or (operation<>'restore' and s.status<>'published') then raise exception 'invalid operation';end if;
 if operation='edit' then
  label:=btrim(label);
  if coalesce(length(label),0) not between 1 and 80 or label ~ '[<>"''&[:cntrl:]]'
    or released is null or released not between date '2020-01-01' and date '2099-12-31' then raise exception 'invalid fields';end if;
  if (s.title,s.release_date) is not distinct from (label,released) then raise exception 'no change';end if;
  if exists(select from public.photo_series t where t.id<>s.id and t.legacy_member=s.legacy_member
     and lower(btrim(t.title))=lower(label) and t.release_date=released) then raise exception 'duplicate series';end if;
  update public.photo_series set title=label,release_date=released,edit_revision=rev+1,updated_at=now()
   where id=s.id returning * into changed;
 else
  update public.photo_series set status=(case when operation='archive' then 'archived' else 'published' end)::public.publication_status,
    edit_revision=rev+1,updated_at=now() where id=s.id returning * into changed;
 end if;
 insert into public.mirine_series_history(series_id,revision,actor,previous,current_value)
 values(s.id,changed.edit_revision,auth.uid(),to_jsonb(s),to_jsonb(changed));
 return changed.edit_revision;
end $$;
revoke all on function public.mirine_manage_series(integer,integer,text,text,date) from public,anon;
grant execute on function public.mirine_manage_series(integer,integer,text,text,date) to authenticated;
drop policy if exists "require visible series" on public.photos;
create policy "require visible series" on public.photos as restrictive for select to anon,authenticated
 using (series_id is null or exists(select 1 from public.photo_series s where s.id=series_id and s.status='published'));
create or replace function public.mirine_publications()
returns table(slot text,credit text,author text) language sql stable security definer set search_path='' as $$
 select r.payload->>'key',r.payload->>'credit',min(r.id::text) over(partition by r.user_id)
 from public.submissions r join public.photos p on p.id=r.photo_id join public.photo_assets a on a.photo_id=p.id
 join public.photo_series s on s.id=p.series_id and s.status='published'
 where r.status='approved' and r.payload->>'v'='4' and p.status='published' and a.variant='original'
 and a.storage_bucket='mirine-community' and a.object_path='approved/'||r.id||'-'||a.sha256||'.webp'
 order by r.reviewed_at desc,r.id
$$;
notify pgrst,'reload schema';
commit;
select 'Mirine Phase 9B ready' as result;
