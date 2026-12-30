-- Mirine 9F. Apply after 0009. No existing business data is rewritten.
begin;
alter table public.mirine_series_history add column if not exists undo_of integer;
alter table public.mirine_series_history add column if not exists undo_reason text;

create or replace function public.mirine_undo_series(target uuid, expected integer, reason text)
returns integer language plpgsql security definer set search_path='' as $$
declare s public.photo_series%rowtype; h public.mirine_series_history%rowtype;
 op text; result integer;
begin
 if public.is_admin() is not true then raise exception 'admin required'; end if;
 if coalesce(length(btrim(reason)),0) not between 2 and 200 or reason !~ '[^[:space:]]' then raise exception 'invalid reason';end if;
 perform pg_advisory_xact_lock(615023);
 select * into s from public.photo_series where id=target for update;
 if not found or s.edit_revision is distinct from expected or s.legacy_index is null then raise exception 'stale series';end if;
 select * into h from public.mirine_series_history where series_id=target and revision=expected;
 if not found or (s.title,s.release_date,s.status::text,s.legacy_index) is distinct from
 (h.current_value->>'title',(h.current_value->>'release_date')::date,h.current_value->>'status',(h.current_value->>'legacy_index')::integer)
 then raise exception 'stale series';end if;
 op:=case when h.previous->>'status'=s.status::text then 'edit'
          when h.previous->>'status'='published' then 'restore'
          when h.previous->>'status'='archived' then 'archive' end;
 result:=public.mirine_manage_series(s.legacy_index,expected,op,h.previous->>'title',(h.previous->>'release_date')::date);
 update public.mirine_series_history set undo_of=expected,undo_reason=btrim(reason)
 where series_id=target and revision=result;
 return result;
end $$;
revoke all on function public.mirine_undo_series(uuid,integer,text) from public,anon;
grant execute on function public.mirine_undo_series(uuid,integer,text) to authenticated;

create or replace function public.mirine_activity(category text,keyword text,page_no integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; q text:=lower(btrim(keyword));
begin
 if public.is_admin() is not true then raise exception 'admin required';end if;
 if category is null or category not in ('all','series','users','review','release')
 or q is null or length(q)>100 or page_no is null or page_no not between 0 and 100000 then raise exception 'invalid query';end if;
 with events(kind,stamp,actor,operation,subject,rev,caption,note,info,can_undo) as (
 select 'series',h.changed_at,h.actor,
 case when h.undo_of is not null then 'undo'
 when h.previous->>'status'=h.current_value->>'status' then 'edit'
 when h.current_value->>'status'='archived' then 'archive' else 'restore' end,
 h.series_id::text,h.revision::bigint,coalesce(m.name_ja,s.legacy_member,'')||' · '||(h.current_value->>'title')||' #'||s.legacy_index,
 h.undo_reason,jsonb_build_object('old_title',h.previous->>'title','new_title',h.current_value->>'title',
 'old_date',h.previous->>'release_date','new_date',h.current_value->>'release_date',
 'old_state',h.previous->>'status','new_state',h.current_value->>'status'),
 s.edit_revision=h.revision and s.title=h.current_value->>'title'
 and s.status::text=h.current_value->>'status' and s.release_date is not distinct from (h.current_value->>'release_date')::date
 from public.mirine_series_history h join public.photo_series s on s.id=h.series_id left join public.members m on m.id=s.legacy_member
 union all
 select 'users',a.recorded,a.actor,case when a.expires is null then 'resume' else 'pause' end,
 a.subject::text,a.revision,coalesce(p.display_name,'')||' #'||left(a.subject::text,8),a.reason,
 jsonb_build_object('until',a.expires),
 a.expires>now() and a.subject<>auth.uid() and not exists(select from public.mirine_contributor_actions newer where newer.subject=a.subject and newer.revision>a.revision)
 and not exists(select from public.user_roles where user_id=a.subject and role in ('reviewer','admin'))
 from public.mirine_contributor_actions a left join public.profiles p on p.id=a.subject
 union all
 select 'review',l.created_at,l.actor_id,l.action,l.submission_id::text,l.id,
 coalesce(t.payload->>'credit','')||' #'||left(t.id::text,8),l.note,jsonb_build_object('slot',t.payload->>'key'),false
 from public.moderation_logs l join public.submissions t on t.id=l.submission_id
 union all
 select 'release',r.decided_at,r.reviewer,r.decision,r.source,0,r.original_name,null,
 jsonb_build_object('count',jsonb_array_length(r.entries)),false from public.mirine_release_reviews r
 ), filtered as (
 select e.*,p.display_name as operator_name from events e left join public.profiles p on p.id=e.actor
 where (category='all' or e.kind=category) and (q='' or strpos(lower(concat_ws(' ',e.caption,e.subject,
 e.actor,p.display_name,e.info->>'old_title',e.info->>'slot',e.note)),q)>0)
 order by stamp desc,kind,subject,rev desc,caption limit 11 offset page_no*10
 )
 select coalesce(jsonb_agg(to_jsonb(f) order by stamp desc,kind,subject,rev desc,caption),'[]') into result from filtered f;
 return result;
end $$;
revoke all on function public.mirine_activity(text,text,integer) from public,anon;
grant execute on function public.mirine_activity(text,text,integer) to authenticated;
notify pgrst,'reload schema';
commit;
select 'Mirine Phase 9F ready' as result;
