-- Mirine V2 after 0005. Does not publish any candidate on installation.
begin;
create table if not exists public.mirine_release_reviews(
 source text not null, original_name text not null,
 decision text not null check(decision in ('publish','dismiss')),
 entries jsonb not null, reviewer uuid references auth.users(id) on delete set null,
 decided_at timestamptz not null default now(), primary key(source,original_name)
);
alter table public.mirine_release_reviews enable row level security;
revoke all on public.mirine_release_reviews from public,anon,authenticated;
create sequence if not exists public.mirine_series_seq maxvalue 1100000;
revoke all on public.mirine_series_seq from public,anon,authenticated;

create or replace function public.mirine_review_release(
 origin text, candidate text, action_name text, series_name text,
 released date, amount integer, selected jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 m record; row_data jsonb; idx integer; result jsonb:='[]'; channel text;
begin
 if public.is_admin() is not true then raise exception 'admin required';end if;
 if origin is null or origin !~ '^https://(www[.]nogizaka46[.]com/s/n46/news/detail|www[.]nogizaka46shop[.]com/product)/[0-9]{2,10}$'
 or coalesce(length(btrim(candidate)),0) not between 1 and 130
 or action_name is null or action_name not in ('publish','dismiss') then raise exception 'invalid candidate';end if;
 channel:=case when origin like '%shop.com/%' then 'shop' else 'news' end;
 perform pg_advisory_xact_lock(615023);
 if exists(select from public.mirine_release_reviews where source=origin and original_name=candidate)
 then raise exception 'already reviewed';end if;
 if action_name='publish' then
  if coalesce(length(btrim(series_name)),0) not between 1 and 80 or series_name ~ '[<>"''&[:cntrl:]]'
  or released is null or released not between date '2020-01-01' and date '2099-12-31'
  or amount is null or amount not in (1,2,3,4,5,6,8)
  or jsonb_typeof(selected) is distinct from 'array' or jsonb_array_length(selected) not between 1 and 11
  then raise exception 'invalid release';end if;
  for row_data in select value from jsonb_array_elements(selected) loop
   select id,sort_order into m from public.members where id=row_data->>'slug' and generation=6 and sort_order between 0 and 10;
   if not found then raise exception 'invalid member';end if;
   idx:=(row_data->>'i')::integer;
   if idx is null then
    idx:=1000000000+nextval('public.mirine_series_seq')*1000+m.sort_order;
   elsif idx<1000000 or idx>=1000000000 or idx%1000<>m.sort_order then raise exception 'invalid index';end if;
   if exists(select from public.photo_series where legacy_index=idx or
     (legacy_member=m.id and lower(btrim(title))=lower(btrim(series_name)) and
       (release_date=released or source_url=origin))) then raise exception 'duplicate series %',m.id;end if;
   insert into public.photo_series(slug,title,category,release_date,source_url,status,legacy_member,legacy_index,expected_count)
    values('release-'||idx,btrim(series_name),case when channel='shop' then '官方商店' else '官方公告' end,released,origin,'published',m.id,idx,amount);
   result:=result||jsonb_build_array(jsonb_build_object('i',idx,'slug',m.id,'name',btrim(series_name),
    'date',to_char(released,'YYYY-MM-DD'),'source',origin,'channel',channel,'n',amount));
  end loop;
 end if;
 insert into public.mirine_release_reviews(source,original_name,decision,entries,reviewer)
 values(origin,candidate,action_name,result,auth.uid());
 return result;
end $$;
revoke all on function public.mirine_review_release(text,text,text,text,date,integer,jsonb) from public,anon;
grant execute on function public.mirine_review_release(text,text,text,text,date,integer,jsonb) to authenticated;

create or replace function public.mirine_release_catalog()
returns table(source text,original_name text,decision text,entries jsonb,decided_at timestamptz)
language sql stable security definer set search_path='' as $$
 select r.source,r.original_name,r.decision,r.entries,r.decided_at from public.mirine_release_reviews r
 order by r.decided_at desc,r.source,r.original_name
$$;
grant execute on function public.mirine_release_catalog() to anon,authenticated;
notify pgrst,'reload schema';
commit;
select 'Mirine Phase 5B ready' as result;
