import {readFileSync,writeFileSync,renameSync,appendFileSync} from 'node:fs'
import {promisify} from 'node:util'
import {execFile} from 'node:child_process'
import {root,people,existing,newsRoot,readNews,shopScan,marketURL,listings,matchPhoto,keepPhotos,duplicate,canon,liveId} from './sources.mjs'
import {channels,diagnostics,due,read,record,report} from './diagnostics.mjs'
const run=promisify(execFile),now=Date.now(),file=new URL(root+'feed/latest.json',import.meta.url)
const data=JSON.parse(readFileSync(file)),states=new Map(data.status.map(s=>[s.channel,s]))
const backup=process.argv.includes('--backup')
const scheduled=channels.filter(k=>(!backup&&process.argv.includes('--full'))||due(k,states.get(k),now,backup))
if(!scheduled.length){console.log('No sources due');process.exit(0)}
const summary=[]
function finish(k,log,status,matches=0){
 const state=record(k,states.get(k),log,status,matches,backup)
 states.set(k,state)
 summary.push(report(state))
}
let seq=Math.max(0,...data.releases.map(r=>Math.floor((r.i-1000000)/1000)))
const drafts=new Map((data.pending||[]).map(r=>[r.key,r]))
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
 if(!scheduled.includes(k))continue
 const log=diagnostics()
 try{
  const result=k==='news'?await read(newsRoot+'api/list/news_v2',log,body=>readNews(body,people)):await shopScan(url=>read(url,log),people)
  for(const row of result.rows)merge(row)
  const unparsed=(result.errors||0)-Object.values(log.issues).reduce((a,b)=>a+b,0)
  if(unparsed>0)log.issues.format=unparsed
  finish(k,log,result.checked+(k==='news'?' 条公告':' 件商品')+(result.errors?'，部分未读到':''))
 }catch{
  if(!Object.keys(log.issues).length)log.issues.format=1
  finish(k,log,'未完成，保留上次结果')
 }
}
if(scheduled.includes('news')||scheduled.includes('shop'))data.pending=[...drafts.values()].slice(-100)
// Approved entries override their preview IDs. A missing migration must not interrupt the official scan.
let reviews=data.reviews||[]
if(!backup)try{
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
 if(!scheduled.includes(channel))return
 let checked=0,matches=0
 const refs=[],log=diagnostics()
 for(const p of people){
  try{
   const results=await read(marketURL(channel,p),log,body=>listings(channel,p,body))
   const candidates=targets.filter(t=>t.slug===p.slug)
   for(const item of results){
    const m=candidates.filter(t=>matchPhoto(t,item,now))
    if(m.length!==1)continue
    const {i,name,slug}=m[0],{link,thumb,price,sold}=item
    matches++
    if(thumb&&item.created&&(i>=1000000||existing.some(x=>x[5]===i&&x[6])))refs.push({i,slug,name,channel,link,thumb,seen:now})
    if(Number.isSafeInteger(price)&&price>0&&price<100000000)prices.set(link,{i,slug,channel,price,link,sold,seen:now})
   }
   checked++
  }catch(e){
   log.missed.push(p.slug)
   if(!e.reason)log.issues.format=(log.issues.format||0)+1
   if(['HTTP 401','HTTP 403','HTTP 429','challenge'].includes(e.reason)){
    log.missed.push(...people.slice(people.indexOf(p)+1).map(x=>x.slug))
    break
   }
  }
 }
 log.coverage=checked
 finish(channel,log,checked+' / '+people.length+' 位成员'+(checked<people.length?'，部分未读到':''),matches)
 return refs
}
const refs=(await Promise.all(['mercari','auction','fleamarket','suruga'].map(scan))).filter(Boolean).flat()
if(scheduled.some(k=>states.get(k).coverage>0)){
 data.previews=keepPhotos(refs,data.previews||[],now)
 writeFileSync(new URL('observations.tmp',file),JSON.stringify([...prices.values()]))
 data.prices=[...prices.values()].sort((a,b)=>b.seen-a.seen).slice(0,500)
}
data.status=[...states.values()]
if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,
 '### V2 · 数据源检查\n\n'+summary.map(s=>'- '+s).join('\n')+'\n')
if(scheduled.every(k=>states.get(k).failures))console.warn('No complete source. Existing records and last success times retained.')
const tmp=new URL('latest.tmp',file)
writeFileSync(tmp,JSON.stringify(data)+'\n')
renameSync(tmp,file)
console.log({releases:data.releases.length,previews:data.previews.length,prices:data.prices.length,pending:data.pending.length})
