import {PGlite} from '@electric-sql/pglite'
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto'
import {readFileSync,readdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
const db=new PGlite({extensions:{pgcrypto}})
const run=sql=>db.exec(sql)
const one=async sql=>Object.values((await db.query(sql)).rows[0])[0]
try{
 await run(`create role authenticated; create role anon;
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
 await run('reset role')
 const snapshot=await db.dumpDataDir('none')
 const restored=new PGlite({extensions:{pgcrypto},loadDataDir:snapshot})
 try {
  const {rows}=await restored.query('select count(*)::int as n from moderation_logs')
  assert.equal(rows[0].n,1)
  console.log('PASS temporary database snapshot restore')
 }finally{await restored.close()}
} catch(e){console.error(e.message,e.detail,e.where);process.exitCode=1}
finally{await db.close()}
