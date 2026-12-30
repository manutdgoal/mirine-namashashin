-- Mirine V2 Phase 9D. No users are restricted by installation.
begin;
create table if not exists public.mirine_contributor_actions (
 revision bigint generated always as identity primary key,
 subject uuid not null references auth.users(id) on delete cascade,
 actor uuid references auth.users(id) on delete set null,
 recorded timestamptz not null default now(),
 expires timestamptz,
 reason text not null check (length(btrim(reason)) between 2 and 200)
);
create index if not exists contributor_latest on public.mirine_contributor_actions(subject,revision desc);
alter table public.mirine_contributor_actions enable row level security;
revoke all on public.mirine_contributor_actions from public,anon,authenticated;

-- Only the caller's own active deadline is exposed to a non-admin.
create or replace function public.mirine_pause_until() returns timestamptz
language sql stable security definer set search_path='' as $$
 select case when expires>now() then expires end from public.mirine_contributor_actions
 where subject=auth.uid() order by revision desc limit 1
$$;
revoke all on function public.mirine_pause_until() from public,anon;
grant execute on function public.mirine_pause_until() to authenticated;

drop policy if exists "community contributor pause" on storage.objects;
create policy "community contributor pause" on storage.objects as restrictive for insert to authenticated
 with check(bucket_id<>'mirine-community' or (select public.mirine_pause_until()) is null);

-- Also reject submission of files uploaded before a pause, including via mirine_submit.
create or replace function public.mirine_guard_submission() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtext(new.user_id::text));
 if coalesce((select expires>now() from public.mirine_contributor_actions
  where subject=new.user_id order by revision desc limit 1),false)
 then raise exception 'submission paused';end if;
 return new;
end $$;
revoke all on function public.mirine_guard_submission() from public,anon,authenticated;
drop trigger if exists mirine_guard_submission on public.submissions;
create trigger mirine_guard_submission before insert on public.submissions
 for each row execute function public.mirine_guard_submission();

create or replace function public.mirine_set_pause(target uuid, expected bigint, days integer, note text)
returns bigint language plpgsql security definer set search_path='' as $$
declare last_row public.mirine_contributor_actions%rowtype; result bigint;
begin
 if public.is_admin() is not true then raise exception 'admin required';end if;
 if target is null or target=auth.uid() or days is null or days not in (0,1,7,30)
 or coalesce(length(btrim(note)),0) not between 2 and 200 or note !~ '[^[:space:]]'
 then raise exception 'invalid action';end if;
 perform pg_advisory_xact_lock(hashtext(target::text));
 if not exists(select from public.profiles where id=target) or exists(
 select from public.user_roles where user_id=target and role in ('admin','reviewer'))
 then raise exception 'protected account';end if;
 select * into last_row from public.mirine_contributor_actions where subject=target order by revision desc limit 1;
 if coalesce(last_row.revision,0) is distinct from expected or
 (days=0) is distinct from coalesce(last_row.expires>now(),false) then raise exception 'stale action';end if;
 insert into public.mirine_contributor_actions(subject,actor,expires,reason)
 values(target,auth.uid(),case when days>0 then now()+days*interval '24 hours' end,btrim(note))
 returning revision into result;
 return result;
end $$;
revoke all on function public.mirine_set_pause(uuid,bigint,integer,text) from public,anon;
grant execute on function public.mirine_set_pause(uuid,bigint,integer,text) to authenticated;

create or replace function public.mirine_contributors(keyword text,scope text,page_no integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; q text:=lower(btrim(keyword));
begin
 if public.is_admin() is not true then raise exception 'admin required';end if;
 if page_no is null or page_no not between 0 and 100000 or q is null or length(q)>100 or
 scope is null or scope not in ('all','paused','posted') then raise exception 'invalid query';end if;
 with people as (
 select p.id,p.display_name,p.username,p.created_at,
 case when exists(select from public.user_roles where user_id=p.id and role='admin') then 'admin'
 when exists(select from public.user_roles where user_id=p.id and role='reviewer') then 'reviewer' else 'member' end as kind,
 coalesce(a.revision,0) as rev,case when a.expires>now() then a.expires end as deadline,
 a.reason,a.recorded
 from public.profiles p left join lateral
 (select * from public.mirine_contributor_actions where subject=p.id order by revision desc limit 1) a on true
 where (scope<>'paused' or a.expires>now())
 and (scope<>'posted' or exists(select from public.submissions where user_id=p.id and payload->>'v'='4'))
 and (q='' or strpos(lower(p.display_name),q)>0 or strpos(lower(p.username),q)>0 or strpos(p.id::text,q)>0
 or exists(select from public.submissions where user_id=p.id and payload->>'v'='4' and strpos(lower(payload->>'credit'),q)>0))
 order by p.created_at desc,p.id limit 11 offset page_no*10
 )
 select coalesce(jsonb_agg(to_jsonb(p)||jsonb_build_object('stats',(
 select jsonb_build_object('total',count(*),'approved',count(*) filter(where status='approved'),
 'pending',count(*) filter(where status='pending'),'rejected',count(*) filter(where status='rejected'),
 'needs_changes',count(*) filter(where status='needs_changes'))
 from public.submissions where user_id=p.id and payload->>'v'='4'),
 'recent',(select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc),'[]') from
 (select payload->>'key' as slot,payload->>'credit' as credit,status,created_at from public.submissions
 where user_id=p.id and payload->>'v'='4' order by created_at desc,id limit 10) t))
 order by p.created_at desc,p.id),'[]') into result from people p;
 return result;
end $$;
revoke all on function public.mirine_contributors(text,text,integer) from public,anon;
grant execute on function public.mirine_contributors(text,text,integer) to authenticated;
notify pgrst,'reload schema';
commit;
select 'Mirine Phase 9D ready' as result;
