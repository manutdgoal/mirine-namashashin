import {readFileSync,existsSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
const root=existsSync(new URL("../archive/catalog.bin",import.meta.url))?"../":"../public/"
const base=JSON.parse(gunzipSync(readFileSync(new URL(root+"archive/catalog.bin",import.meta.url))).toString())
export {root}
export const people=base.members.map(({name,slug,index})=>({name,slug,index}))
export const existing=base.series.map(x=>[people[Math.floor(x.i/1000)].slug,x.name,x.date,x.official||'',x.n,x.i,!x.cover&&x.filled===0])
// Fixed, public, read-through caches. A request never supplies URLs, listings or release data.
const newsRoot='https://www.nogizaka46.com/s/n46/',shopRoot='https://www.nogizaka46shop.com'
const watchKinds=['news','shop','suruga','mercari','auction','fleamarket']
const labelsWatch={news:'官网公告',shop:'官方商店',mercari:'メルカリ',suruga:'骏河屋',auction:'Yahoo! 拍卖',fleamarket:'Yahoo! フリマ'}
const watchOrigin={'news':newsRoot+'news/detail/','shop':shopRoot+'/product/'}
const slotsAllowed=[1,2,3,4,5,6,8]
const dSlash=s=>s.slice(0,10).replaceAll('/','-')
const watchClean=(t,max=80)=>String(t||'').replace(/&(?:amp;)?times;|&#215;/gi,'×').replace(/&(?:nbsp|amp|quot|lt|gt);/gi,' ').replace(/<[^>]*>/g,' ').replace(/[<>"'&`\x00-\x1f\x7f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max)
const canon=s=>String(s).normalize('NFKC').toLowerCase().replace(/special/g,'スペシャル').replace(/[×\s「」『』、・.!?/_\-〜()]+/gu,'').replaceAll('ビッグリボン','ビックリボン')
const permittedDate=s=>/^20\d\d-\d\d-\d\d$/.test(s)&&!isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s
const eventDay=(text,date)=>{
 const m=text.match(/(?:(20\d\d)年)?(\d{1,2})月(\d{1,2})日/)
 if(!m)return date
 const year=m[1]||(+date.slice(0,4)+(+date.slice(5,7)===12&&+m[2]===1?1:0))
 const dt=year+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0')
 return permittedDate(dt)?dt:date
}
function candidate(channel,code,name,date,n,reason,targets,automatic=false,title=''){
 name=watchClean(name)
 if(!name||!/^\d{2,10}$/.test(code)||!permittedDate(date))return
 const source=watchOrigin[channel]+code
 return {key:channel+'-'+code+'-'+canon(name),channel,source,name,date,n:slotsAllowed.includes(n)?n:0,reason:watchClean(reason,145),targets,automatic:!!automatic,title:watchClean(title,130)}
}
// Lottery details can be announced weeks before the single is released.
// Split prints from signed prizes. A postcard is never a photo slot.
function lotteryPhotos(a,plain,list){
 const s=plain.replace(/\s+/g,'')
 if(!s.includes('秘蔵生写真')||!a.title?.includes('抽選'))return []
 const series=a.title.match(/(\d+(?:st|nd|rd|th))シングル[「『]([^」』]+)[」』]/)
 if(!series||parseInt(series[1])<43)return []
 const name=series[1]+'「'+series[2]+'」'
 const known=String(a.code)==='102387'&&name==='43rd「君ロス」'
 const date=known?'2026-12-02':dSlash(a.date)
 const rows=[]
 for(const [tokens,signed] of [[1,false],[2,true]]){
  const title=series[1]+'シングル『'+series[2]+'』'+(signed?'サイン入り':'')+'秘蔵生写真'
  const index=s.indexOf('■'+tokens+'枚応募'+title)
  if(index<0)continue
  const block=s.slice(index+1).split('■')[0]
  const clear=known&&block.includes('各メンバーにつき10名様')&&(!signed||block.includes('直筆のサイン'))
  rows.push(candidate('news',String(a.code),name+(signed?'直筆サイン入り':'')+'秘蔵生写真',date,1,
    tokens+' 枚応募 · '+(clear?'各成员 10 名':'核对参与成员及发行日'),list.map(p=>p.slug),clear,a.title))
 }
 return rows.filter(Boolean)
}

// 乃木コレ has its own storefront, outside the dated monthly categories.
async function collectionScan(get,list){
 const raw=await get(shopRoot+'/category/430')
 const rows=[],seen=new Set()
 let products=0,errors=0
 for(const m of raw.matchAll(/href="\/product\/(\d+)"[^>]*>([\s\S]{1,2600}?)<\/a>/g)){
  const title=m[2].match(/<p[^>]*class="[^"]*itemName[^"]*"[^>]*>([^<]+)<\/p>/)?.[1]
  if(!title?.includes('乃木コレランダム生写真')||seen.has(m[1]))continue
  seen.add(m[1])
  products++
  const code=m[1]
  if(+code<16487)continue
  const name=watchClean(title.split('/').slice(1).join('/'))
  let details
  try{details=await get(shopRoot+'/product/'+code)}catch{errors++;continue}
  const day=details.match(/販売受付期間[\s\S]{0,160}?(20\d\d\/\d\d\/\d\d)/)?.[1]
  if(!name||!day||!permittedDate(dSlash(day))){errors++;continue}
  const text=watchClean(details,150000).replace(/\s+/g,'')
  const targets=list.filter(p=>!text.includes(p.name+'の販売はございません')).map(p=>p.slug)
  const confirmed=code==='16487'&&name==='43rd制服'&&day==='2026/12/27'&&
   text.includes('乃木コレランダム生写真5枚セット/43rd制服')&&text.includes('32名×計5種全160種')&&
   text.includes('ノーマル3種+レア1種+スーパーレア1種')&&text.includes('【計4枚セット】')&&targets.length===11
  if(confirmed){
   for(const variant of ['N＋R','SR'])
    rows.push(candidate('shop',code,name+' · 乃木コレ '+variant,dSlash(day),4,
      variant==='SR'?'金色箔押签名印刷 · 四张一组':'普通三款与银色箔押 R 一款',targets,true,title))
  }else{
   rows.push(candidate('shop',code,name+' · 乃木コレ',dSlash(day),0,'核对成员、稀有款与套装张数',targets,false,title))
  }
 }
 if(!products)throw Error('未读取到乃木コレ商品')
 return {rows:rows.filter(Boolean),checked:[...seen].filter(code=>+code>=16487).length,errors}
}
function readNews(body,list){
 const arr=JSON.parse(body).data
 if(!Array.isArray(arr)||!arr.some(x=>x.code&&x.title&&x.text))throw Error('公告格式有变')
 const found=[]
 for(const a of arr){
  const plain=String(a.text||'').replace(/&times;|&#215;/gi,'×').replaceAll('&nbsp;',' ').replace(/<[^>]*>/g,' ')
  const date=dSlash(a.date||'')
  if(!plain.includes('生写真')||!permittedDate(date))continue
  const lottery=lotteryPhotos(a,plain,list)
  if(lottery.length){found.push(...lottery);continue}
  if(date<'2026-12-01')continue
  const items=new Map()
  if(/グッズ|生写真/.test(a.title)){
   for(const m of plain.matchAll(/[・●◆]\s*([^・■●◆※\n]{1,70}?)\s*(\d{1,2})\s*名\s*[xX×✕]\s*(\d+)\s*カット/g)){
    const name=watchClean(m[1]).replace(/^(?:ランダム)?生写真[「：: ]*/,'').replace(/」$/,'')
    if(!name||/キーホルダー|缶バッジ|アクリル|ステッカー|ポストカード|タオル/.test(name))continue
    const n=+m[3],count=+m[2],allSix=count===11&&/6期生|６期生/.test(a.title)
    const targets=list.filter(p=>!plain.includes(p.name+'は含まれません')&&!plain.includes(p.name+'は不参加')).map(p=>p.slug)
    const changed=/訂正|誤表記|変更前|↓|&darr;|修正前/.test(plain.slice(0,1200))
    const clear=(allSix||/全メンバー|メンバー全員/.test(plain)||a.code==='102539'&&count===32&&name==='アウター×スカート')&&!changed
    const info=count+' 人 × '+n+' 款'+(clear?' · 已核对参与范围':' · 请核对成员、场次和开售日')
    items.set(canon(name),candidate('news',a.code,name,eventDay(plain.slice(0,180),date),n,info,targets,clear,a.title))
   }
  }
  if(!items.size&&!/配信スタート|Music Video公開|先行配信/.test(a.title)&&/(?:生写真.{0,18}(?:封入|抽選|販売|プレゼント|特典)|(?:特典|ランダム|個別|秘蔵|直筆|会場限定|撮りおろし)生写真)/.test(plain)&&!/注意事項/.test(a.title)){
    const pos=plain.indexOf('生写真')
    items.set('lead',candidate('news',a.code,a.title,date,0,plain.slice(Math.max(0,pos-32),pos+58),list.map(p=>p.slug),false,a.title))
  }
  found.push(...items.values())
 }
 return {rows:found.filter(Boolean),latest:dSlash(arr[0].date),checked:arr.length}
}
async function shopScan(get,list){
 const html=await get(shopRoot+'/category/2')
 const groups=new Map()
 for(const m of html.matchAll(/<option[^>]*value="(\d+)"[^>]*>([^<]*?(20\d\d)年(\d{1,2})月[^<]*生写真[^<]*)<\/option>/g)){
  if(!/ランダム|個別/.test(m[2])||(/個別/.test(m[2])&&!m[2].includes('/')))continue
  const month=m[3]+'-'+m[4].padStart(2,'0')
  if(month>='2026-11')groups.set(m[1],month)
 }
 if(!groups.size)throw Error('商店分类格式有变')
 const selected=[...groups].sort((a,b)=>b[1].localeCompare(a[1])).slice(0,10)
 let count=0,errors=0
 const rows=[]
 for(const [cat,month]of selected){
  let page=1
  while(page<=4){
   let raw
   try{raw=await get(shopRoot+'/category/'+cat+(page===1?'':'?p='+page))}catch{errors++;break}
   let num=0
   for(const m of raw.matchAll(/href="\/product\/(\d+)"[^>]*>([\s\S]{1,2200}?)<\/a>/g)){
    const t=m[2].match(/<p[^>]*class="[^"]*itemName[^"]*"[^>]*>([^<]+)<\/p>/)?.[1]
    if(!t||!t.includes('生写真'))continue
    num++;count++
    const person=list.find(x=>canon(t).endsWith(canon(x.name)))
    const single=t.includes('個別')
    if(single&&!person)continue
    let name=watchClean(t.split('/').slice(1).join('/')||t)
    if(person)name=name.replace(person.name,'').trim()
    const target=person?[person.slug]:list.map(p=>p.slug)
    if(existing.some(r=>r[3]===shopRoot+'/product/'+m[1]&&(!person||r[0]===person.slug))&&target.every(s=>existing.some(r=>r[0]===s&&(r[3]===shopRoot+'/product/'+m[1]||canon(name)===canon(r[1])&&r[2].startsWith(month)))))continue
    let details=''
    try{details=await get(shopRoot+'/product/'+m[1])}catch{errors++}
    const day=details.match(/販売受付期間[\s\S]{0,160}?(20\d\d\/\d\d\/\d\d)/)?.[1]
    const n=single?Number(t.match(/個別生写真(\d+)枚/)?.[1]):Number(details.match(/\d+名\s*(?:&times;|×|x)\s*(\d+)カット/)?.[1])
    const clearly=!!day&&!!n&&(single&&!!person||/全メンバー|メンバー全員/.test(details.slice(-14000)))
    rows.push(candidate('shop',m[1],name,day?dSlash(day):month+'-01',n,(person?person.name+' · 个人指定':'随机包 · 需核对参加成员')+(day?'':' · 日期暂按月份显示'),target,clearly,t))
   }
   if(!num)errors++
   if(!raw.includes('/category/'+cat+'?p='+(page+1)+'"'))break
   page++
  }
 }
 if(!count)throw Error('未读取到商品')
 try{
  const special=await collectionScan(get,list)
  rows.push(...special.rows)
  count+=special.checked
  errors+=special.errors
 }catch{errors++}
 return {rows:rows.filter(Boolean),checked:count,errors}
}
const marketBase={mercari:'https://jp.mercari.com/',suruga:'https://www.suruga-ya.jp/',auction:'https://auctions.yahoo.co.jp/',fleamarket:'https://paypayfleamarket.yahoo.co.jp/'}
function marketURL(k,p){
 const q=encodeURIComponent(p.name+' 生写真')
 return marketBase[k]+({mercari:'search?keyword='+q,suruga:'search?category=&search_word='+q+'&ck=true',auction:'closedsearch/closedsearch/'+q,fleamarket:'search/'+q})[k]
}
// Use only links and small previews declared in public listing results.
// Do not import seller images into the collection or infer individual poses.
const mercImage=/^https:\/\/static\.mercdn\.net\/thumb\/item\/webp\/(m\d{8,14})_1\.jpg\?\d{9,13}$/
const fleaImage=/^https:\/\/auc-pctr\.c\.yimg\.jp\/i\/auctions\.c\.yimg\.jp\/images\.auctions\.yahoo\.co\.jp\/image\/[A-Za-z0-9_./-]+\.jpe?g\?[A-Za-z0-9&=._/-]+$/
function listings(k,p,html){
 const links=new Map(),name=canon(p.name)
 const add=(path,t,price=0,sold=false,thumb='',created=0)=>{
  t=watchClean(t,130)
  if(!canon(t).includes(name)||/アクリル|キーホルダー|タオル|チェキ|ポスター|ホルダー|缶バッジ/.test(t)||links.has(path))return
  const item={member:p.slug,title:t,link:marketBase[k]+path,price:Number(price)||0,sold}
  if(thumb){item.thumb=thumb;item.created=created}
  links.set(path,item)
 }
 if(k==='mercari'){
  const source=html.replaceAll('\\"','"')
  for(const a of source.matchAll(/\{\s*"id"\s*:\s*"(m\d{8,14})"[^{}]{1,1400}/g)){
   const get=key=>a[0].match(new RegExp('"'+key+'"\\s*:\\s*"?([^",}]+)'))?.[1]||''
   const thumb=a[0].match(/"thumbnails"\s*:\s*\[\s*"([^"]+)"/)?.[1]||''
   const status=get('status')
   if(!/^ITEM_STATUS_(?:ON_SALE|SOLD_OUT|TRADING)$/.test(status))continue
   add('item/'+a[1],get('name'),get('price'),status!=='ITEM_STATUS_ON_SALE',thumb.match(mercImage)?.[1]===a[1]?thumb:'',Number(get('created'))*1000)
  }
  for(const m of html.matchAll(/href="(?:https:\/\/jp\.mercari\.com)?\/item\/(m\d{8,14})"([^]*?)<\/a>/g)){
   const title=m[2].match(/<img[^>]*?alt="([^"]+)"/)?.[1]?.replace(/のサムネイル$/,'')
   if(title)add('item/'+m[1],title)
  }
 }else if(k==='suruga'){
  for(const m of html.matchAll(/href="(?:https:\/\/www\.suruga-ya\.jp)?\/product\/detail\/([A-Z0-9]+)[^"]*"[\s\S]{0,1350}?<h3 class="product-name">([^<]*)/g))add('product/detail/'+m[1],m[2])
 }else if(k==='auction'){
  for(const a of html.split('"auctionId":"').slice(1,150)){
   const id=a.match(/^(\w+)"/)?.[1],detail=a.slice(0,8500)
   const bids=Number(detail.match(/"bidCount":(\d+)/)?.[1])
   if(id&&bids>0)add('jp/auction/'+id,detail.match(/"title":"([^"]+)"/)?.[1],detail.match(/"price":(\d+)/)?.[1],true)
  }
  for(const m of html.matchAll(/cid:(\w+);catid:\d+;etc:p=(\d+),b=(\d+),[\s\S]{0,1790}?alt="([^"]+)"/g))if(+m[3])add('jp/auction/'+m[1],m[4],m[2],true)
 }else{
  for(const m of html.matchAll(/\{"id":"(z\d+)","title":"([^"]+)"[^{}]{1,550}?"openTime":"([^"]+)"[^{}]{1,250}?"thumbnailImageUrl":"([^"]+)"/g)){
   const thumb=m[4].replaceAll('\\u0026','&')
   add('item/'+m[1],m[2],m[0].match(/"price":(\d+)/)?.[1],false,fleaImage.test(thumb)?thumb:'',Date.parse(m[3]))
  }
  for(const m of html.matchAll(/href="\/item\/(\w+)"[\s\S]{0,940}?alt="([^"]+)"/g))add('item/'+m[1],m[2])
 }
 return [...links.values()].slice(0,120)
}
function matchPhoto(target,hit,now){
 if(target.slug!==hit.member||target.n!==3)return false
 const day=Date.parse(target.date+'T00:00:00+09:00')
 if(!day||day>now||day<now-60*86400000||(hit.created&&(hit.created<day||hit.created>now+300000)))return false
 const label=canon(target.name),t=canon(hit.title)
 if(label.length<4||!t.includes(label)||!t.includes('コンプ')||/セミ|難あり|直筆|サイン|まとめ|セット売|複数|バラ売り|オリパ|福袋|非公式|トレ案|求む|[456789]種|[456789]枚|[2-9]コンプ/.test(t))return false
 const owners=people.filter(p=>t.includes(canon(p.name)))
 if(owners.length!==1||owners[0].slug!==target.slug)return false
 // Ignore unrelated text, multiple costumes and mismatched set sizes.
 const tail=t.replace(canon(owners[0].name),'').replace(label,'').replace(/乃木坂46|乃木坂|生写真|3種|3枚|フルコンプ|コンプリート|コンプ|京都|会場限定|リアルミーグリ|リアミ|会場|全国ツアー|ランダム|未開封|年|月/g,'').replaceAll(target.date.slice(0,4),'').replaceAll(target.date.slice(5,7),'')
 return !tail
}
function keepPhotos(fresh,previous,now){
 const unique=new Set(),out=[]
 for(const v of [...fresh,...previous]){
  if(!v?.link||unique.has(v.link)||now-v.seen>14*86400000||out.filter(p=>p.i===v.i).length>=3)continue
  unique.add(v.link);out.push(v)
 }
 return out.slice(0,100)
}
const liveId=(seq,p)=>1000000+seq*1000+p.index
function duplicate(r,slug){
 return existing.some(([s,n,d,u])=>s===slug&&(r.source===u&&r.channel==='shop'||canon(n)===canon(r.name)&&Math.abs(Date.parse(d)-Date.parse(r.date))<=100*86400000))
}
export {newsRoot,readNews,shopScan,marketURL,listings,matchPhoto,keepPhotos,duplicate,canon,liveId}
