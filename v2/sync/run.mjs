import {readFileSync,writeFileSync,renameSync} from 'node:fs'
import {promisify} from 'node:util'
import {execFile} from 'node:child_process'
import {root,people,existing,newsRoot,readNews,shopScan,marketURL,listings,matchPhoto,keepPhotos,duplicate,canon,liveId} from './sources.mjs'
const run=promisify(execFile),now=Date.now(),file=new URL(root+'feed/latest.json',import.meta.url)
const data=JSON.parse(readFileSync(file)),states=new Map(data.status.map(s=>[s.channel,s]))
const get=async url=>(await run('curl',['-fsS','--proto','=https','--max-time','20','--max-filesize','6000000','--retry','1','--retry-max-time','24',url],{maxBuffer:6100000})).stdout
let seq=Math.max(0,...data.releases.map(r=>Math.floor((r.i-1000000)/1000)))
const drafts=new Map((data.pending||[]).map(r=>[r.key,r]))
function record(channel,ok,errors,status,matches=0){
 const checked=Date.now(),old=states.get(channel)
 console.log(channel,status,errors?'partial or failed':'ok',matches)
 states.set(channel,{channel,success:ok?checked:old?.success||0,checked,failures:errors?(old?.failures||0)+1:0,matches,status,via:'v2'})
}
function merge(r){
 const targets=people.filter(p=>r.targets.includes(p.slug)&&!duplicate(r,p.slug)&&!data.releases.some(x=>x.slug===p.slug&&canon(x.name)===canon(r.name)&&Math.abs(Date.parse(x.date)-Date.parse(r.date))<=8640000000))
 if(!targets.length){drafts.delete(r.key);return}
 if(!r.automatic||!r.n){drafts.set(r.key,{...r,targets:targets.map(p=>p.slug)});return}
 drafts.delete(r.key)
 for(const p of targets){
  const {date,name,n,channel,source}=r
  data.releases.unshift({date,name,n,channel,source,slug:p.slug,i:liveId(++seq,p),created:now})
 }
}
for(const k of ['news','shop']){
 try{
  const result=k==='news'?readNews(await get(newsRoot+'api/list/news_v2'),people):await shopScan(get,people)
  for(const row of result.rows)merge(row)
  record(k,true,result.errors,result.checked+(k==='news'?' 条公告':' 件商品')+(result.errors?'，部分未读到':''))
 }catch{record(k,false,true,'未完成，保留上次结果')}
}
data.pending=[...drafts.values()].slice(-100)
// Approved entries override their preview IDs. A missing migration must not interrupt the official scan.
let reviews=data.reviews||[]
try{
 const fresh=[]
 for(let offset=0;;offset+=500){
  const url='https://nntwbkawrtvpvtryfmvj.supabase.co/rest/v1/rpc/mirine_release_catalog?limit=500&offset='+offset
  const {stdout}=await run('curl',['-fsS','--max-time','20','-H','apikey: sb_publishable_Cu9xGzrBxGf98FYA35gzqw_FUnYZBU0',url],{maxBuffer:5000000})
  const page=JSON.parse(stdout)
  if(!Array.isArray(page))throw Error()
  fresh.push(...page)
  if(page.length<500)break
 }
 data.reviews=reviews=fresh
}catch{console.warn('Release decisions unavailable; keeping last snapshot')}
const current=[...data.releases.filter(x=>!reviews.some(r=>r.source===x.source&&r.original_name===x.name)),...reviews.flatMap(r=>r.entries)]
const targets=[...existing.map(([slug,name,date,,n,i])=>({slug,name,date,n,i})),...current].filter(t=>t.n===3&&Date.parse(t.date)>now-61*86400000)
const prices=new Map((data.prices||[]).filter(v=>now-v.seen<14*86400000).map(v=>[v.link,v]))
async function scan(channel){
 const prev=states.get(channel)
 if(!process.argv.includes('--full')&&prev?.via==='v2'&&now-prev.checked<(prev.failures?6:23)*3600000)return
 let checked=0,matches=0
 const refs=[]
 for(const p of people){
  try{
   const results=listings(channel,p,await get(marketURL(channel,p)))
   if(!results.length)continue
   checked++
   const candidates=targets.filter(t=>t.slug===p.slug)
   for(const item of results){
    const m=candidates.filter(t=>matchPhoto(t,item,now))
    if(m.length!==1)continue
    const {i,name,slug}=m[0],{link,thumb,price,sold}=item
    matches++
    if(thumb&&item.created&&(i>=1000000||existing.some(x=>x[5]===i&&x[6])))refs.push({i,slug,name,channel,link,thumb,seen:now})
    if(Number.isSafeInteger(price)&&price>0&&price<100000000)prices.set(link,{i,slug,channel,price,link,sold,seen:now})
   }
  }catch{/* Each member is independent. */}
 }
 data.previews=keepPhotos(refs,data.previews||[],now)
 record(channel,checked>0,checked<people.length,checked+' / '+people.length+' 位成员'+(checked<people.length?'，部分未读到':''),matches)
}
await Promise.all(['mercari','auction','fleamarket','suruga'].map(scan))
writeFileSync(new URL('observations.tmp',file),JSON.stringify([...prices.values()]))
data.prices=[...prices.values()].sort((a,b)=>b.seen-a.seen).slice(0,500)
data.status=[...states.values()]
if(!data.status.some(s=>s.checked>=now&&s.success>=now))throw Error('All sources failed, keeping previous snapshot')
const tmp=new URL('latest.tmp',file)
writeFileSync(tmp,JSON.stringify(data)+'\n')
renameSync(tmp,file)
console.log({releases:data.releases.length,previews:data.previews.length,prices:data.prices.length,pending:data.pending.length})
