import {ui} from "../lib/ui"
import type {SupabaseClient} from '@supabase/supabase-js'
type Person={slug:string,name:string}
type Entry={slug:string,i:number,date:string,n:number,name:string,source:string}
type Hint=Entry&{targets?:string[],reason?:string}
type Decision={source:string,original_name:string,entries:Entry[],decided_at:string}
type Feed={releases:Hint[],pending?:Hint[],reviews?:Decision[]}
type Existing={i:number,name:string,date:string,official:string}
const official=/^https:\/\/(www\.nogizaka46\.com\/s\/n46\/news\/detail|www\.nogizaka46shop\.com\/product)\/\d+$/
export class Releases{
 decisions:Decision[]=[]
 ready=false
 constructor(private db:SupabaseClient){}
 async read(){
  const result:Decision[]=[]
  try{
   for(let offset=0;;offset+=500){
    const {data,error}=await this.db.rpc('mirine_release_catalog').range(offset,offset+499).abortSignal(AbortSignal.timeout(7000))
    if(error||!data)return
    result.push(...data)
    if(data.length<500)break
   }
   this.decisions=result;this.ready=true
  }catch{return}
 }
 reviewed(x:Hint){return this.decisions.some(d=>d.source===x.source&&d.original_name===x.name)}
 merge(feed:Feed){
  if(!this.ready)this.decisions=feed.reviews||[]
  return {...feed,releases:[...this.decisions.flatMap(d=>d.entries.map(r=>({...r,approved:true}))),...feed.releases.filter(r=>!this.reviewed(r))],
   pending:(feed.pending||[]).filter(r=>!this.reviewed(r))}
 }
 draw(body:HTMLElement,feed:Feed,people:Person[],base:Existing[]){
  function text(parent:HTMLElement,tag:string,value:string){
   const e=document.createElement(tag);e.textContent=value;parent.append(e);return e
  }
  if(!this.ready){text(body,'p',ui("未连接新品审核接口。请确认已执行 0006 数据库升级后刷新。"));return}
  const groups=new Map<string,Hint[]>()
  for(const r of [...feed.releases,...feed.pending||[]]){
   if(!official.test(r.source)||this.reviewed(r))continue
   const k=r.source+'|'+r.name
   groups.set(k,[...groups.get(k)||[],r])
  }
  text(body,'p',`${ui("待核对")} `+groups.size+` ${ui("条 · 请先查看官方原文。已入库的成员不重复添加。")}`)
  for(const rows of groups.values()){
   const r=rows[0],card=document.createElement('details')
   body.append(card)
   text(card,'summary',r.date+'　'+r.name)
   const a=document.createElement('a');a.href=r.source;a.target='_blank';a.rel='noopener noreferrer';a.textContent=ui("查看官方原文 ↗");card.append(a)
   if(r.reason)text(card,'p',r.reason)
   const form=document.createElement('form')
   form.innerHTML=`<label>${ui("套装名称")}<input required maxlength="80" name="series"></label><label>${ui("发行日期")}<input type="date" name="date" required></label><label>${ui("每人张数")}<select name="size" required><option value="">${ui("请核对张数")}</option></select></label><div class="roster"></div><p class="selection"></p><button>${ui("确认入库并开放补图")}</button><button type="button">${ui("不收录此线索")}</button><p role="status"></p>`
   card.append(form)
   const name=form.querySelector<HTMLInputElement>('[name=series]')!,date=form.querySelector<HTMLInputElement>('[name=date]')!,size=form.querySelector('select')!
   name.value=r.name;date.value=r.date
   for(const n of [1,2,3,4,5,6,8])size.add(new Option(n+` ${ui("张")}`,String(n)))
   size.value=r.n?String(r.n):''
   const controls=people.map((p,index)=>{
    const label=document.createElement('label'),box=document.createElement('input')
    box.type='checkbox';box.value=p.slug
    box.checked=rows.some(x=>x.slug===p.slug||x.targets?.includes(p.slug))
    label.dataset.existing=" "+ui("已收录");label.append(box,p.name);form.querySelector('.roster')!.append(label)
    return {p,index,box,linked:rows.find(x=>x.slug===p.slug)?.i}
   })
   const chosen=()=>controls.filter(c=>c.box.checked&&!c.box.disabled)
   const update=()=>{
    for(const c of controls){
     c.box.disabled=base.some(x=>(x.i>=1000000?x.i%1000:Math.floor(x.i/1000))===c.index&&x.name.trim()===name.value.trim()&&(x.date===date.value||x.official===r.source))
     c.box.parentElement!.classList.toggle('exists',c.box.disabled)
    }
    form.querySelector('.selection')!.textContent=`${ui("新增")} `+chosen().length+` ${ui("人 ·")} `+chosen().length*Number(size.value)+` ${ui("个位置")}`
   }
   update();form.oninput=update
   const buttons=form.querySelectorAll('button'),msg=form.querySelector('[role=status]')!
   const decide=async(publish:boolean)=>{
    const selected=chosen().map(c=>({slug:c.p.slug,i:c.linked??null}))
    if(publish&&(!selected.length||!name.value.trim()||/[<>"'&]/.test(name.value))){msg.textContent=ui("请核对名称并至少选择一名未入库的成员。");return}
    const warning=publish?ui("确认发布「")+name.value.trim()+`${ui("」？共")} `+selected.length+` ${ui("人，每人")} `+size.value+` ${ui("张。未勾选的临时预览将隐藏。")}`:ui("确认不收录此线索？对应临时预览将隐藏。")
    if(!confirm(warning))return
    buttons.forEach(b=>b.disabled=true)
    try{
     const {error}=await this.db.rpc('mirine_review_release',{origin:r.source,candidate:r.name,action_name:publish?'publish':'dismiss',series_name:name.value.trim(),released:date.value||null,amount:Number(size.value),selected})
     if(error){msg.textContent=error.message.includes('duplicate')?ui("已有相同套装，请刷新核对。"):ui("操作未确认，请刷新查看审核记录。");return}
     location.reload()
    }catch{msg.textContent=ui("网络异常，请刷新核对。")}finally{buttons.forEach(b=>b.disabled=false)}
   }
   form.onsubmit=e=>{e.preventDefault();void decide(true)}
   buttons[1].onclick=()=>decide(false)
  }
  const log=document.createElement('details');body.append(log)
  text(log,'summary',`${ui("已处理 ·")} `+this.decisions.length)
  for(const r of this.decisions)text(log,'p',r.decided_at.slice(0,10)+' · '+r.original_name+' · '+(r.entries.length?`${ui("已入库")} `+r.entries.length+` ${ui("人")}`:ui("未收录")))
 }
}
