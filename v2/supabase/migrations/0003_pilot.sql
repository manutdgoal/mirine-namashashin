-- Run after 0002, only on Mirine V2. No changes to auth users or legacy files.
begin;
insert into public.members(id,name_ja,generation,sort_order)
select id,name,6,idx from jsonb_to_recordset('[{"id": "mirine", "name": "増田三莉音", "idx": 0}, {"id": "akari", "name": "海邉朱莉", "idx": 1}, {"id": "hinano", "name": "大越ひなの", "idx": 2}, {"id": "moeka", "name": "矢田萌華", "idx": 3}, {"id": "mitsuki", "name": "瀬戸口心月", "idx": 4}, {"id": "urumi", "name": "森平麗心", "idx": 5}, {"id": "yuna", "name": "鈴木佑捺", "idx": 6}, {"id": "kawabata", "name": "川端晃菜", "idx": 7}, {"id": "ozu", "name": "小津玲奈", "idx": 8}, {"id": "atago", "name": "愛宕心響", "idx": 9}, {"id": "rio", "name": "長嶋凛桜", "idx": 10}]') as m(id text,name text,idx int)
on conflict(id) do nothing;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('mirine-pilot','mirine-pilot',false,1048576,array['image/webp']);
create policy "pilot admin insert" on storage.objects for insert to authenticated
with check(bucket_id='mirine-pilot' and public.is_admin() and name ~ '^[0-2]-(original|thumbnail)[.]webp$');
create policy "pilot admin read" on storage.objects for select to authenticated
using(bucket_id='mirine-pilot' and public.is_admin());
create policy "pilot released read" on storage.objects for select to anon,authenticated
using(bucket_id='mirine-pilot' and exists(select 1 from public.photo_assets a
join public.photos p on p.id=a.photo_id where a.storage_bucket='mirine-pilot'
and a.object_path=storage.objects.name and p.status='published'));
create function public.publish_mirine_pilot() returns int language plpgsql security definer
set search_path='' as $$
declare s uuid; p uuid; f record;
begin
 if public.is_admin() is not true then raise exception 'admin required'; end if;
 perform pg_advisory_xact_lock(615023);
 select id into s from public.photo_series where slug='v1-dahlia-20261219';
 if found then
   if (select count(*) from public.photos where series_id=s and member_id='mirine' and status='published')=3 then return 3; end if;
   raise exception 'series conflict';
 end if;
 insert into public.photo_series(slug,title,category,release_date,source_url,status)
 values('v1-dahlia-20261219','ダリア','大感謝祭','2026-12-19','https://www.nogizaka46.com/s/n46/news/detail/102491','published') returning id into s;
 for f in select * from jsonb_to_recordset('[{"name": "0-original.webp", "sha": "ba09421e4c2c1094e10c99b56f820c68924254af534e3500058e7b1921e0edd2", "size": 12184, "w": 272, "h": 384, "variant": "original", "code": "mirine-000-0", "source": "https://jp.mercari.com/item/m25716523744"}, {"name": "0-thumbnail.webp", "sha": "9baeb5b5c0ceef1bb511780be1acd032e7f10d1fbe7a42cbc4a11e8adab0c11a", "size": 4308, "w": 136, "h": 192, "variant": "thumbnail", "code": "mirine-000-0", "source": "https://jp.mercari.com/item/m25716523744"}, {"name": "1-original.webp", "sha": "fee9b54498c3b3b6fb033c3f95e980868839d5b0f80ac332b916dede95d0d508", "size": 11908, "w": 272, "h": 384, "variant": "original", "code": "mirine-000-1", "source": "https://jp.mercari.com/item/m25716523744"}, {"name": "1-thumbnail.webp", "sha": "7b999d2eaa36c616333f60fbe90451ef12da3361df73d7ae3c995707ccd20356", "size": 4266, "w": 136, "h": 192, "variant": "thumbnail", "code": "mirine-000-1", "source": "https://jp.mercari.com/item/m25716523744"}, {"name": "2-original.webp", "sha": "833cbd530558286d644335e83cb0e28076a50fab6456f9c2a5d5b00cd94cda46", "size": 8294, "w": 271, "h": 384, "variant": "original", "code": "mirine-000-2", "source": "https://jp.mercari.com/item/m25716523744"}, {"name": "2-thumbnail.webp", "sha": "753967662817f48f8886f8524c8d043a4650a8fa8d7b532df7e993d22b925ebe", "size": 2900, "w": 135, "h": 192, "variant": "thumbnail", "code": "mirine-000-2", "source": "https://jp.mercari.com/item/m25716523744"}]') as t(name text,sha text,size int,w int,h int,variant text,code text,source text)
 loop
   if not exists(select from storage.objects o where o.bucket_id='mirine-pilot' and o.name=f.name
    and (o.metadata->>'size')::bigint=f.size and o.metadata->>'mimetype'='image/webp')
    then raise exception 'missing or invalid asset %',f.name; end if;
   if f.variant='original' then
    insert into public.photos(member_id,series_id,catalog_code,title,source_url,status,created_by)
    values('mirine',s,f.code,'ダリア',f.source,'published',auth.uid()) returning id into p;
   end if;
   insert into public.photo_assets(photo_id,variant,storage_bucket,object_path,mime_type,byte_size,width,height,sha256)
   values(p,f.variant,'mirine-pilot',f.name,'image/webp',f.size,f.w,f.h,f.sha);
 end loop;
 return 3;
end $$;
revoke all on function public.publish_mirine_pilot() from public,anon;
grant execute on function public.publish_mirine_pilot() to authenticated;
commit;
select count(*) as members_v2 from public.members where generation=6;
