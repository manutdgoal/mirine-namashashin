import {PGlite} from '@electric-sql/pglite'
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto'
import {readFileSync,readdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
const db=new PGlite({extensions:{pgcrypto}})
const run=sql=>db.exec(sql)
const one=async sql=>Object.values((await db.query(sql)).rows[0])[0]
try{
 await run(`create role service_role bypassrls;create role authenticated; create role anon;
 create schema auth;create schema storage;
 grant usage on schema auth,storage to anon,authenticated;
 create table auth.users(id uuid primary key,raw_user_meta_data jsonb default '{}');
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid default gen_random_uuid(),name text,bucket_id text,metadata jsonb,created_at timestamptz default now(),unique(bucket_id,name));
 alter table storage.objects enable row level security;
 grant select,insert on storage.objects to authenticated;
 grant select on storage.objects to anon;`)
 const dir='supabase/migrations/'
 for(const f of readdirSync(dir).filter(x=>x.endsWith('.sql')).sort()){
  await run(readFileSync(dir+f,'utf8'));console.log('Applied',f)
 }
 const a=randomUUID(),b=randomUUID(),admin=randomUUID()
 const asUser=id=>run(`reset role; set test.uid='${id}'; set role ${id?'authenticated':'anon'}`)
 await run(`insert into auth.users(id) values ('${a}'),('${b}'),('${admin}');
 insert into public.user_roles(user_id,role) values ('${admin}','admin')`)
 assert.equal(await one('select count(*)::int from profiles'),3)
 await asUser(a)
 assert.equal(await one('select count(*)::int from profiles'),1)
 console.log('PASS profile visibility')
 const file=a+'/'+randomUUID()+'.webp'
 const upload=(path,size=100,type='image/webp')=>run(`insert into storage.objects(bucket_id,name,metadata) values ('mirine-community','${path}','{"mimetype":"${type}","size":${size}}')`)
 await run(`reset role;insert into photo_series(slug,title,status,legacy_index,expected_count,legacy_member)
 values ('test','Test','published',1,3,'mirine')`)
 await asUser(a)
 await upload(file)
 const submit=path=>one(`select mirine_submit(1,0,'${path}','Example','')`)
 const id=await submit(file)
 await assert.rejects(submit(file),/already pending/)
 const hash='a'.repeat(64)
 const publish=()=>run(`select mirine_review('${id}','approved','','${hash}')`)
 await asUser(b)
 assert.equal(await one('select count(*)::int from submissions'),0)
 assert.equal(await one('select count(*)::int from storage.objects'),0)
 await assert.rejects(publish(),/admin required/)
 for(const [size,type] of [[3145729,'image/webp'],[120,'image/png']]){
  const bad=b+'/'+randomUUID()+'.webp'
  await upload(bad,size,type)
  await assert.rejects(submit(bad),/missing upload/)
 }
 for(let i=2;i<20;i++)await upload(b+'/'+randomUUID()+'.webp')
 assert.equal(await one('select mirine_can_upload()'),false)
 console.log('PASS private uploads, type, size, daily limit, duplicate submissions, moderator role')
 await asUser(admin)
 await upload('approved/'+id+'-'+hash+'.webp')
 await publish()
 await assert.rejects(publish(),/not pending/)
 assert.equal(await one('select count(*)::int from moderation_logs'),1)
 await asUser('')
 assert.equal(await one('select count(*)::int from storage.objects'),1)
 assert.equal(await one('select credit from mirine_publications()'),'Example')
 const pid=await one('select id from photos')
 await asUser(a)
 for(const table of ['favorites','owned_photos']){
  await run(`insert into ${table}(user_id,photo_id) values ('${a}','${pid}')`)
  await asUser(b)
  assert.equal(await one('select count(*)::int from '+table),0)
  await asUser(a)
  assert.equal(await one('select count(*)::int from '+table),1)
 }
 console.log('PASS audit, publication and account isolation')
 const edit=(rev,op,title='New')=>one(`select mirine_manage_series(1,${rev},'${op}','${title}','2026-12-29')`)
 await assert.rejects(edit(0,'archive'),/admin required/)
 await assert.rejects(one("select count(*) from mirine_manage_list('mirine','',false,0)"),/admin required/)
 await asUser(admin)
 await assert.rejects(edit(0,'edit','<img>'),/invalid fields/)
 assert.equal(await edit(0,'edit'),1)
 await assert.rejects(edit(0,'archive'),/stale series/)
 assert.equal(await one("select label from mirine_manage_list('mirine','2026-12',false,0)"),'New')
 assert.equal(await edit(1,'archive'),2)
 assert.equal(await one("select rev from mirine_manage_list('mirine','New',true,0)"),2)
 await asUser('')
 assert.equal(await one("select count(*)::int from photos"),0)
 assert.equal(await one("select count(*)::int from mirine_publications()"),0)
 assert.equal(await one("select mirine_catalog_changes()->0->>'hidden'"),'true')
 await assert.rejects(edit(2,'restore'),/permission denied/)
 await asUser(admin)
 assert.equal(await edit(2,'restore'),3)
 await asUser(a)
 assert.equal(await one("select id from photos"),pid)
 for(const t of ['favorites','owned_photos'])assert.equal(await one('select count(*)::int from '+t),1)
 await run('reset role')
 assert.equal(await one("select count(*)::int from mirine_series_history"),3)
 console.log('PASS admin edit, stale revision, withdrawal, restore, retained collection and audit')
 await run('reset role')
 const people=(q='',scope='all')=>one(`select mirine_contributors('${q}','${scope}',0)`)
 const pause=(days,expected=0,target=a)=>one(`select mirine_set_pause('${target}',${expected},${days},'test reason')::int`)
 await asUser('')
 await assert.rejects(people(),/permission denied/)
 await asUser(a)
 const spare=a+'/'+randomUUID()+'.webp'
 await upload(spare)
 await assert.rejects(people(),/admin required/)
 await assert.rejects(pause(1),/admin required/)
 await asUser(admin)
 assert.equal((await people('Example','posted'))[0].stats.approved,1)
 await assert.rejects(pause(7,0,admin),/invalid action/)
 await assert.rejects(pause(99),/invalid action/)
 const rev=await pause(7)
 assert.equal((await people('','paused'))[0].id,a)
 await assert.rejects(pause(0,0),/stale action/)
 await asUser(a)
 assert.ok(await one('select mirine_pause_until()'))
 await assert.rejects(upload(a+'/'+randomUUID()+'.webp'),/row-level security/)
 await assert.rejects(submit(spare),/submission paused/)
 await assert.rejects(one('select count(*) from mirine_contributor_actions'),/permission denied/)
 assert.equal(await one('select count(*)::int from favorites'),1)
 await asUser(b)
 assert.equal(await one('select mirine_pause_until()'),null)
 await asUser(admin)
 const resumed=await pause(0,rev)
 await asUser(a)
 assert.equal(await one('select mirine_pause_until()'),null)
 await submit(spare)
 await asUser(admin)
 await pause(1,resumed)
 await run("reset role;update mirine_contributor_actions set expires=now()-interval '1 hour' where expires is not null")
 await asUser(a)
 assert.equal(await one('select mirine_pause_until()'),null)
 await upload(a+'/'+randomUUID()+'.webp')
 await run('reset role')
 console.log('PASS contributor privacy, storage and submit pause, conflict, manual and automatic recovery')
 await run("set role service_role;insert into mirine_backup_health(task) values('db'),('images')")
 await asUser(a)
 assert.equal(await one('select count(*)::int from mirine_backup_health'),0)
 await assert.rejects(run("update mirine_backup_health set reported_at=now()"),/permission denied/)
 await asUser('')
 await assert.rejects(one('select * from mirine_backup_health'),/permission denied/)
 await asUser(admin)
 assert.equal(await one('select count(*)::int from mirine_backup_health'),2)
 await assert.rejects(run('delete from mirine_backup_health'),/permission denied/)
 await run('reset role')
 console.log('PASS admin-only monitoring and server-only status writes')
 const snapshot=await db.dumpDataDir('none')
 const restored=new PGlite({extensions:{pgcrypto},loadDataDir:snapshot})
 try {
  const {rows}=await restored.query('select count(*)::int as n from moderation_logs')
  assert.equal(rows[0].n,1)
  console.log('PASS temporary database snapshot restore')
 }finally{await restored.close()}
} catch(e){console.error(e.message,e.detail,e.where);process.exitCode=1}
finally{await db.close()}
