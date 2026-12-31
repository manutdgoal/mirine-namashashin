import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {root,people,existing,readNews,matchPhoto,liveId} from './sources.mjs'
const d=JSON.parse(readFileSync(new URL(root+'feed/latest.json',import.meta.url)))
assert.equal(people.length,11)
assert.equal(new Set(d.releases.map(x=>x.i)).size,d.releases.length)
const targets=new Map(existing.map(x=>[x[5],x[0]]))
for(const x of d.releases){
 assert.equal(people[x.i%1000].slug,x.slug)
 assert.equal(x.i,liveId(Math.floor((x.i-1000000)/1000),people[x.i%1000]))
 assert(!targets.has(x.i))
 targets.set(x.i,x.slug)
}
for(const review of d.reviews||[])for(const x of review.entries){assert.equal(people[x.i%1000].slug,x.slug);targets.set(x.i,x.slug)}
for(const r of [...d.prices,...d.previews])assert.equal(targets.get(r.i),r.slug)
const hit={member:'mirine',title:'増田三莉音 ダリア コンプ'}
const target={slug:'mirine',name:'ダリア',n:3,date:'2026-12-19'}
assert(!matchPhoto(target,{...hit,title:hit.title+' セミ'},Date.parse('2026-12-30')))
const probe=readNews(JSON.stringify({data:[{date:'2027/01/14',code:'102700',title:'6期生 生写真',text:'生写真・テスト衣装 11名×3カット'}]}),people)
assert.equal(probe.rows[0].targets.length,11)
assert(probe.rows[0].automatic)
console.log('Feed verified',d.releases.length,d.prices.length)

import {channels} from './diagnostics.mjs'
assert.deepEqual(d.roster,people.map(p=>p.slug))
assert.deepEqual(d.status.map(s=>s.channel).sort(),[...channels].sort())
for(const s of d.status){
 assert(Number.isInteger(s.failures)&&s.failures>=0)
 assert(s.checked>0&&s.success>=0&&s.success<=s.checked)
 if(s.coverage!=null){
  assert.equal(s.coverage+new Set(s.missed).size,people.length)
  assert(s.missed.every(slug=>d.roster.includes(slug)))
  assert.equal(s.coverage===people.length,s.failures===0)
 }
 if(s.issues)assert.equal(!!Object.keys(s.issues).length,!!s.failures)
}
const seen=new Set()
for(const p of d.previews){
 assert(!seen.has(p.link))
 seen.add(p.link)
 const link=new URL(p.link),image=new URL(p.thumb)
 if(p.channel==='mercari'){
  assert.equal(link.origin,'https://jp.mercari.com')
  assert.match(link.pathname,/^\/item\/m\d{8,14}$/)
  assert.equal(image.origin,'https://static.mercdn.net')
  assert.equal(image.pathname,'/thumb/item/webp/'+link.pathname.slice(6)+'_1.jpg')
 }else{
  assert.equal(p.channel,'fleamarket')
  assert.equal(link.origin,'https://paypayfleamarket.yahoo.co.jp')
  assert.equal(image.origin,'https://auc-pctr.c.yimg.jp')
 }
}
