import type {SupabaseClient} from '@supabase/supabase-js'
import {ui} from '../lib/ui'
import {digest} from '../gallery/archive'
type Person={slug:string,name:string}
import {dimensions,inspect,type Photo} from "./qualityRules"
function add<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement,tag:K,text=''){
 const node=document.createElement(tag);node.textContent=text;parent.append(node);return node
}
export async function quality(body:HTMLElement,db:SupabaseClient,people:Person[],title:(key:string)=>string,offer:(key:string)=>void){
 body.replaceChildren()
 const progress=add(body,'p',ui('读取中…'))
 progress.setAttribute('role','status')
 const photos:Photo[]=[]
 try{
  const admin=await db.rpc('is_admin')
  if(admin.error||admin.data!==true){progress.textContent=ui('无法确认管理员权限，请刷新页面。');return}
  let total=0
  do{
   if(!body.isConnected)return
   const {data,count,error}=await db.from('photos').select('catalog_code,member_id,photo_assets(variant,sha256,object_path,storage_bucket,crop_pct,width,height,byte_size)',{count:'exact'})
    .eq('status','published').order('id').range(photos.length,photos.length+499).abortSignal(AbortSignal.timeout(15000))
   if(error||!data||count==null||(!data.length&&count>0)||(photos.length&&total!==count))throw Error()
   total=count
   photos.push(...data)
   progress.textContent=ui('读取中…')+' '+photos.length+' / '+total
  }while(photos.length<total)
  if(photos.length!==total)throw Error()
 }catch{
  progress.textContent=ui('读取失败，请重试。')
  add(body,'button',ui('重试')).onclick=()=>void quality(body,db,people,title,offer)
  return
 }
 if(!body.isConnected)return
 const {rows,groups}=inspect(photos)
 const duplicate=(r:typeof rows[number])=>(groups.get(r.group)||0)>1
 const low=(r:typeof rows[number])=>!!(r.d?.w&&r.d.h&&r.d.low)
 const unknown=(r:typeof rows[number])=>!r.invalid&&!r.failed&&(!r.d?.w||!r.d.h)
 const issue=(r:typeof rows[number])=>r.invalid||r.failed
 const modes=[duplicate,issue,low,unknown,()=>true]
 const labels=[ui('疑似重复'),ui('异常待查'),ui('分辨率偏低'),ui('尺寸未知'),ui('全部位置')]
 const pairs=[...groups.entries()].filter(([,count])=>count>1).map(([k])=>k)
 progress.className='scope'
 add(body,'small',ui('按原图指纹和裁切范围比对。短边不足 240 像素仅作提示。'))
 const filters=add(body,'section');filters.className='editScope'
 const who=add(filters,'select');who.setAttribute('aria-label',ui('选择成员'))
 add(who,'option',ui('全部成员')).value=''
 for(const m of people)add(who,'option',m.name).value=m.slug
 const mode=add(filters,'select');mode.setAttribute('aria-label',ui('图片检查'))
 labels.forEach(label=>add(mode,'option',label))
 mode.selectedIndex=Math.max(0,modes.findIndex(fn=>rows.some(fn)))
 const search=add(body,'input');search.type='search';search.placeholder=ui('查找套装');search.setAttribute('aria-label',search.placeholder)
 const reload=add(body,'button',ui('重新筛选'))
 const list=add(body,'section')
 let version=0
 function render(page=0,frozen?:typeof rows){
  const v=++version
  list.replaceChildren()
  const current=()=>v===version&&body.isConnected
  const term=search.value.trim().toLowerCase()
  const subset=rows.filter(r=>(!who.value||r.p.member_id===who.value)&&(!term||title(r.key).toLowerCase().includes(term)))
  updateCounts()
  const matches=frozen??subset.filter(modes[mode.selectedIndex])
  if(!mode.selectedIndex)matches.sort((a,b)=>a.group.localeCompare(b.group))
  if(!matches.length){add(list,'p',ui('暂无记录。'));return}
  const range=matches.slice(page*10,page*10+10)
  const scan=add(list,'button',ui('检查本页原图')+' · '+range.length)
  const status=add(list,'small')
  const jobs=range.map(r=>{
   const card=add(list,'article');card.className='photoCheck'
   const text=add(card,'section')
   add(text,'b',r.key?title(r.key):r.p.catalog_code)
   const note=add(text,'small')
   const describe=()=>{
    const info=[]
    if(duplicate(r))info.push(ui('重复组')+' #'+(pairs.indexOf(r.group)+1)+' × '+groups.get(r.group))
    if(r.invalid)info.push(ui('原图信息异常'))
    else if(r.failed)info.push(ui('校验未通过，请重试'))
    else if(unknown(r))info.push(ui('尺寸未知'))
    else if(r.d)info.push(r.d.w+' × '+r.d.h+(low(r)?' · '+ui('分辨率偏低'):''))
    if(r.checked)info.push('✓')
    note.textContent=info.join(' · ')
   }
   describe()
   if(r.key&&title(r.key)!==r.key)add(text,'button',ui('提交替换图')).onclick=()=>offer(r.key)
   return async()=>{
    const a=r.a
    if(!a||r.invalid||!current())return
    r.failed=false;r.checked=false
    try{
     const result=await db.storage.from(a.storage_bucket).download(a.object_path,{}, {signal:AbortSignal.timeout(15000)})
     if(!current())return
     if(!result.data||await digest(result.data)!==a.sha256?.toLowerCase())throw Error()
     const img=await createImageBitmap(result.data)
     try{
      const d=dimensions(a.crop_pct,img.width,img.height)
      if(!d||!d.w||!d.h)throw Error()
      const c=add(card,'canvas')
      c.width=100;c.height=Math.min(260,Math.max(1,Math.round(100*d.h/d.w)))
      c.getContext('2d')!.drawImage(img,img.width*d.frame[0]/100,img.height*d.frame[1]/100,d.w,d.h,0,0,c.width,c.height)
      r.d=d;r.checked=true
     }finally{img.close()}
    }catch{r.failed=true}
    describe()
   }
  })
  scan.onclick=async()=>{
   scan.disabled=true
   for(const c of list.querySelectorAll('canvas'))c.remove()
   for(const [i,job] of jobs.entries()){
    if(!current())return
    status.textContent=' '+(i+1)+' / '+jobs.length
    await job()
   }
   if(!current())return
   scan.disabled=false
   status.textContent=' '+ui('已验原图')+' '+range.filter(r=>r.checked).length+' / '+range.length
   updateCounts()
  }
  function updateCounts(){
   labels.forEach((name,i)=>mode.options[i].textContent=name+' · '+subset.filter(modes[i]).length)
   progress.textContent=ui('全部位置')+' '+rows.length+' · '+ui('重复组')+' '+pairs.length+' · '+ui('已验原图')+' '+rows.filter(r=>r.checked).length
  }
  function move(next:number){render(next,matches);body.closest('dialog')?.scrollTo(0,0)}
  if(page)add(list,'button',ui('上一页')).onclick=()=>move(page-1)
  add(list,'span',' '+(page+1)+' / '+Math.ceil(matches.length/10)+' ')
  if((page+1)*10<matches.length)add(list,'button',ui('下一页')).onclick=()=>move(page+1)
 }
 reload.onclick=()=>render()
 who.onchange=mode.onchange=search.oninput=()=>render()
 render()
}
