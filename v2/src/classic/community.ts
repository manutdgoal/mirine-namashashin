import {activity} from "./activity"
import {contributors,localDate} from "./contributors"
import {quality} from "./quality"
import {ui} from "../lib/ui"
import {Releases} from './releases'
import type {SupabaseClient} from '@supabase/supabase-js'
import {digest} from '../gallery/archive'
import './community.css'
type Publication={slot:string,credit:string,author:string}
type Choice={key:string,title:string,series:string,pose:string,date:string,missing:boolean}
type Ticket={user_id?:string,id:string,asset_path:string,payload:{key:string,credit:string,description:string},status:string,reviewer_note:string,created_at:string}
const states=():Record<string,string>=>({pending:ui("待审核"),approved:ui("已通过"),rejected:ui("已驳回"),needs_changes:ui("请修改")})
async function encode(file:Blob){
 if(file.size>15728640||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error(ui("请选择 15 MB 以内的 JPG、PNG 或 WebP"))
 const image=await createImageBitmap(file)
 const c=document.createElement('canvas'),scale=Math.min(1,2200/Math.max(image.width,image.height))
 c.width=Math.round(image.width*scale);c.height=Math.round(image.height*scale)
 c.getContext('2d')!.drawImage(image,0,0,c.width,c.height);image.close()
 const blob=await new Promise<Blob|null>(resolve=>c.toBlob(resolve,'image/webp',.93))
 if(!blob||blob.type!=='image/webp'||blob.size>3145728)throw Error(ui("转换失败或图片过大，请换一张图"))
 return blob
}
export class Community{
 records:Publication[]=[]
 ready=false
 admin=false
 releases:Releases
 constructor(private db:SupabaseClient,private uid:string){this.releases=new Releases(db)}
 get client(){return this.db}
 async init(){
  try{
   const pages:Publication[]=[]
   for(let i=0;;i+=500){
    const {data,error}=await this.db.rpc('mirine_publications').range(i,i+499).abortSignal(AbortSignal.timeout(9000))
    if(error||!data)return
    pages.push(...data)
    if(data.length<500)break
   }
   this.records=pages;this.ready=true
  }catch{return}
 }
 mount(box:HTMLDialogElement,choices:(key:string)=>{name:string,rows:Choice[]},title:(key:string)=>string,login:()=>void,open:(i:number)=>void,newItems:(body:HTMLElement)=>void,manage:(body:HTMLElement)=>void,people:{slug:string,name:string}[]){
  const bucket=this.db.storage.from('mirine-community')
  const get=<E extends HTMLElement=HTMLElement>(s:string)=>box.querySelector<E>(s)!
  let preview='',version=0
  function reset(){version++;if(preview)URL.revokeObjectURL(preview);preview=''}
  box.addEventListener('close',reset)
  const panel=(label:string)=>{
   reset()
   box.innerHTML=`<section class="hub"><header><b></b><button aria-label="${ui("关闭")}">×</button></header><nav></nav><main></main><p role="status"></p></section>`
   get('header b').textContent=label
   get('header button').onclick=()=>box.close()
   if(!box.open)box.showModal()
   box.scrollTop=0
   const nav=get('nav')
   button(nav,ui("投稿"),()=>offer())
   button(nav,ui("我的投稿"),()=>history(false))
   button(nav,ui("贡献榜"),credits)
   if(this.admin){button(nav,ui("审核台"),()=>history(true));button(nav,ui("审核历史"),()=>history(true,true));button(nav,ui("新品审核"),()=>newItems(panel(ui("新品审核"))))}
   return get('main')
  }
  function button(parent:HTMLElement,name:string,fn:()=>void){
   const b=document.createElement('button');b.type='button';b.textContent=name;b.onclick=fn;parent.append(b);return b
  }
  function line(parent:HTMLElement,text:string){const p=document.createElement('p');p.textContent=text;parent.append(p)}
  const requireUser=()=>{if(this.uid)return true;box.close();login();return false}
  const offer=(key='',old?:Ticket)=>{
   if(!requireUser())return
   const body=panel(ui("投稿补图")),v=version
   const {name,rows:list}=choices(key)
   if(key&&!list.some(x=>x.key===key)){line(body,ui("本套尚未录入云端目录，请在正式收录后投稿。"));return}
   if(!list.length){line(body,name+` ${ui("暂无可补图的位置。可在写真详情页提交更高清版本。")}`);return}
   body.innerHTML=`<form><label>${ui("查找套装")}<input type="search" placeholder="${ui("套装名、款式或月份")}"></label>
    <p class="scope" aria-live="polite"></p><div class="targets" role="radiogroup" aria-label="${ui("投稿位置")}"></div>
    <label>${ui("单张写真")}<input type="file" required accept="image/jpeg,image/webp,image/png"></label><img hidden alt="${ui("投稿预览")}">
    <label>${ui("公开署名")}<input name="credit" required maxlength="30" placeholder="${ui("昵称，或填写匿名")}"></label>
    <label>${ui("给管理员的说明")}<textarea maxlength="500" placeholder="${ui("图片来源或修正说明")}"></textarea></label>
    <label><input type="checkbox" required> ${ui("我有权分享此图，同意审核通过后公开图片和署名。")}</label>
    <button>${ui("提交审核")}</button></form>`
   const search=get<HTMLInputElement>('input[type=search]'),targets=get('.targets'),file=get<HTMLInputElement>('input[type=file]'),img=get<HTMLImageElement>('img'),status=get('[role=status]')
   const credit=get<HTMLInputElement>('[name=credit]'),desc=get<HTMLTextAreaElement>('textarea')
   credit.value=old?.payload.credit||'';desc.value=old?.payload.description||''
   if(key)search.closest('label')!.hidden=true
   const options=()=>{
    const q=search.value.trim().toLowerCase()
    const rows=list.filter(c=>c.title.toLowerCase().includes(q))
    const selected=targets.querySelector<HTMLInputElement>('input:checked')?.value
    get('.scope').textContent=key?(list[0].missing?ui("指定补图位置"):ui("提交更高清版本")):name+` ${ui("· 待补图")} `+rows.length+' / '+list.length+` ${ui("张")}`
    targets.replaceChildren(...rows.map(c=>{
     const label=document.createElement('label'),radio=document.createElement('input')
     radio.type='radio';radio.name='target';radio.required=true;radio.value=c.key
     radio.checked=key===c.key||selected===c.key
     const info=document.createElement('span'),series=document.createElement('strong'),date=document.createElement('time'),pose=document.createElement('span')
     series.textContent=c.series
     date.dateTime=c.date;date.textContent=(key?name+' · ':'')+c.date.replaceAll('-','.')
     pose.className='poseTag';pose.textContent=c.pose
     info.append(series,date);label.append(radio,info,pose)
     return label
    }))
    targets.scrollTop=0
    if(!rows.length)line(targets,ui("没有匹配的位置，请更换关键词。"))
   }
   options()
   search.oninput=options
   file.onchange=()=>{
    if(preview)URL.revokeObjectURL(preview)
    img.hidden=!file.files?.length
    if(file.files?.length)img.src=preview=URL.createObjectURL(file.files[0])
   }
   const submit=get<HTMLButtonElement>('form button')
   get('form').onsubmit=async e=>{
    e.preventDefault()
    if(!credit.value.trim()){status.textContent=ui("请填写署名");return}
    const chosen=targets.querySelector<HTMLInputElement>('input:checked')
    if(!chosen){status.textContent=ui("请选择投稿位置");return}
    const [idx,pos]=chosen.value.split('-').map(Number)
    const input={idx,pos,credit:credit.value.trim(),description:desc.value,path:this.uid+'/'+crypto.randomUUID()+'.webp'}
    submit.disabled=true;status.textContent=ui("正在处理照片…")
    try{
     const original=file.files![0]
     const pause=await this.db.rpc('mirine_pause_until').abortSignal(AbortSignal.timeout(5000))
     if(v!==version)return
     if(typeof pause.data==='string')throw Error(ui('已暂停投稿')+' · '+ui('自动恢复时间')+' '+localDate(pause.data))
     const blob=await encode(original)
     if(v!==version)return
     const up=await bucket.upload(input.path,blob)
     if(up.error)throw Error(ui("上传失败，请检查网络或投稿额度（每天最多 20 张）。"))
     const {error}=await this.db.rpc('mirine_submit',input)
     if(error)throw Error(error.message.includes('submission paused')?ui('已暂停投稿'):error.message.includes('already pending')?ui("该位置已有待审投稿。"):ui("提交未确认，请先检查我的投稿。"))
     if(v===version){const done=panel(ui("已提交审核"));line(done,ui("通过后图片与署名会在图鉴公开。"));button(done,ui("查看我的投稿"),()=>history(false))}
    }catch(e){status.textContent=e instanceof Error?e.message:ui("提交失败")}finally{submit.disabled=false}
   }
  }
  const peoplePanel=(id='')=>contributors(panel(ui('用户管理')),this.db,title,states(),id)
  const history=async(review:boolean,past=false,page=0)=>{
   if(!requireUser())return
   const body=panel(review?past?ui("审核历史"):ui("待审核投稿"):ui("我的投稿")),v=version
   body.textContent=ui("读取中…")
   let q=this.db.from('submissions').select('id,user_id,asset_path,payload,status,reviewer_note,created_at').eq('payload->>v','4')
   if(!review)q=q.eq('user_id',this.uid)
   else q=past?q.neq('status','pending'):q.eq('status','pending')
   const {data,error}=await q.order('created_at',{ascending:false}).range(page*15,page*15+15)
   if(v!==version)return
   body.textContent=error?ui("读取失败，请重试。"):data?.length?'':ui("暂无记录。")
   for(const r of (data||[]).slice(0,15) as Ticket[]){
    const item=document.createElement('article');body.append(item)
    line(item,title(r.payload.key))
    line(item,states()[r.status]+' · '+r.payload.credit+' · '+r.created_at.slice(0,10))
    if(r.payload.description)line(item,r.payload.description)
    if(r.reviewer_note)line(item,ui("审核意见：")+r.reviewer_note)
    if(!review&&['needs_changes','rejected'].includes(r.status))button(item,ui("修改后重新投稿"),()=>offer(r.payload.key,r))
    if(review&&r.user_id)button(item,ui('查看投稿人'),()=>peoplePanel(r.user_id))
    if(review&&!past)button(item,ui("查看并审核"),()=>inspect(r))
   }
   if(page)button(body,ui("上一页"),()=>history(review,past,page-1))
   if(data&&data.length>15)button(body,ui("下一页"),()=>history(review,past,page+1))
  }
  const inspect=async(r:Ticket)=>{
   const body=panel(ui("审核投稿")),v=version
   line(body,title(r.payload.key));line(body,ui("署名：")+r.payload.credit+'　'+(r.payload.description||''))
   const status=get('[role=status]');status.textContent=ui("读取待审图…")
   try{
    const {data}=await bucket.download(r.asset_path)
    if(!data)throw Error()
    const blob=await encode(data)
    if(v!==version)return
    const img=new Image();img.src=preview=URL.createObjectURL(blob);body.append(img);await img.decode()
    status.textContent=''
    const note=document.createElement('textarea');note.maxLength=500;note.placeholder=ui("审核意见（退修或驳回时必填）");body.append(note)
    for(const decision of ['approved','needs_changes','rejected'])button(body,decision==='approved'?ui("通过并发布"):decision==='needs_changes'?ui("要求修改"):ui("驳回"),async()=>{
     const feedback=note.value.trim()
     if(decision!=='approved'&&!feedback){status.textContent=ui("请填写审核意见");return}
     if(decision==='approved'&&!confirm(ui("确认将此图和署名公开？如已有图片，将替换该位置的原图。")))return
     const buttons=body.querySelectorAll('button')
     buttons.forEach(b=>b.disabled=true)
     try{
      let checksum=null
      if(decision==='approved'){
       checksum=await digest(blob)
       const upload=await bucket.upload('approved/'+r.id+'-'+checksum+'.webp',blob)
       if(upload.error&&String((upload.error as {statusCode?:string}).statusCode)!=='409')throw Error()
      }
      const {error}=await this.db.rpc('mirine_review',{ticket:r.id,decision,feedback,checksum})
      if(error){status.textContent=error.message.includes('slot changed')?ui("该位置已更新，请退修并重新投稿。"):ui("审核未确认，请检查审核历史。");return}
      if(decision==='approved')location.reload()
      else if(v===version)void history(true)
     }catch{status.textContent=ui("操作未确认，请检查审核历史。")}finally{buttons.forEach(b=>b.disabled=false)}
    })
   }catch{status.textContent=ui("无法预览，暂不可发布。")}
  }
  const credits=()=>{
   const body=panel(ui("图鉴共创者"))
   line(body,ui("按当前在图鉴展示的供图数量统计。"))
   const groups=new Map<string,Publication[]>()
   for(const p of this.records){if(!groups.has(p.author))groups.set(p.author,[]);groups.get(p.author)!.push(p)}
   if(!groups.size)line(body,ui("还没有公开投稿。"))
   for(const rows of [...groups.values()].sort((a,b)=>b.length-a.length)){
    const details=document.createElement('details'),s=document.createElement('summary')
    s.textContent=rows[0].credit+' · '+rows.length+` ${ui("张")}`;details.append(s);body.append(details)
    for(const p of rows)button(details,title(p.slot),()=>{box.close();open(Number(p.slot.split('-')[0]))})
   }
  }
  if(this.uid)void this.db.rpc('is_admin').then(({data})=>{
   if(data===true){this.admin=true;const b=document.getElementById('review')!;b.hidden=false;b.onclick=()=>history(true)}
  })
  return {offer,credits,audit:()=>activity(panel(ui('操作日志')),this.db,title),people:()=>peoplePanel(),quality:()=>quality(panel(ui("图片检查")),this.db,people,title,offer),manage:()=>manage(panel(ui("套装管理"))),review:()=>history(true),past:()=>history(true,true),news:()=>newItems(panel(ui("新品审核")))}
 }
}
