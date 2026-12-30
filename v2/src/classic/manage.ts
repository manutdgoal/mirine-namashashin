import type {SupabaseClient} from '@supabase/supabase-js'
import {ui} from '../lib/ui'

type Row={idx:number,label:string,released:string|null,quantity:number,rev:number}
type Person={slug:string,name:string}
type Patch={i:number,name:string,date:string,hidden:boolean}
const cache='mirine.catalog.patches.v1'
export async function changes(db:SupabaseClient){
 const valid=(rows:unknown):rows is Patch[]=>Array.isArray(rows)&&rows.every(x=>x&&Number.isSafeInteger(x.i)&&
  (x.hidden===true||(x.hidden===false&&typeof x.name==='string'&&!/[<>"'&]/.test(x.name)&&/^20\d\d-\d\d-\d\d$/.test(x.date))))
 let rows:Patch[]=[]
 try{
  const {data,error}=await db.rpc('mirine_catalog_changes').abortSignal(AbortSignal.timeout(3500))
  if(error||!valid(data))throw Error()
  rows=data
  try{localStorage.setItem(cache,JSON.stringify(rows))}catch{}
 }catch{
  try{const saved=JSON.parse(localStorage.getItem(cache)||'[]');if(valid(saved))rows=saved}catch{}
 }
 return new Map(rows.map(r=>[r.i,r]))
}

function add<T extends keyof HTMLElementTagNameMap>(box:HTMLElement,tag:T,value=''){
 const el=document.createElement(tag);el.textContent=value;box.append(el);return el
}
export function manage(box:HTMLElement,db:SupabaseClient,people:Person[],initial:string){
 const scope=add(box,'section');scope.className='editScope'
 const person=add(scope,'select');person.setAttribute('aria-label',ui('选择成员'))
 for(const m of people)add(person,'option',m.name).value=m.slug
 person.value=initial
 const state=add(scope,'select');state.setAttribute('aria-label',ui('发布状态'))
 add(state,'option',ui('展示中'));add(state,'option',ui('已撤下'))
 const search=add(box,'input');search.type='search';search.maxLength=100
 search.placeholder=ui('套装名或年月');search.setAttribute('aria-label',search.placeholder)
 const results=add(box,'section')
 let version=0,timer=0,busy=false
 async function list(page=0){
  clearTimeout(timer)
  const v=++version,hidden=state.selectedIndex===1
  results.textContent=ui('读取中…')
  const {data,error}=await db.rpc('mirine_manage_list',{person:person.value,keyword:search.value,hidden,page_no:page})
  if(v!==version||!box.isConnected)return
  results.replaceChildren()
  if(error||!Array.isArray(data)){
   results.textContent=error?.code==='PGRST202'?ui('请先执行 0007 数据库升级'):ui('读取失败，请重试。')
   add(results,'button',ui('重试')).onclick=()=>void list(page)
   return
  }
  if(!data.length)add(results,'p',ui('暂无记录。'))
  for(const row of data.slice(0,10) as Row[]){
   const fold=add(results,'details')
   fold.className='seriesEdit'
   const summary=add(fold,'summary',row.label)
   add(summary,'small',(row.released||'—')+' · '+row.quantity+' '+ui('张')+' · #'+row.idx)
   const form=add(fold,'form')
   const name=add(add(form,'label',ui('套装名称')),'input')
   name.value=row.label;name.maxLength=80;name.required=true
   const date=add(add(form,'label',ui('发行日期')),'input')
   date.type='date';date.value=row.released||'';date.min='2020-01-01';date.max='2099-12-31';date.required=true
   if(hidden){name.disabled=date.disabled=true}
   else add(form,'button',ui('保存修正')).type='submit'
   const toggle=add(form,'button',hidden?ui('恢复展示'):ui('撤下本套'))
   toggle.type='button';toggle.className='secondary'
   const msg=add(fold,'p');msg.setAttribute('role','status')
   async function submit(op:'edit'|'archive'|'restore'){
    if(busy)return
    const edit=op==='edit',label=name.value.trim()
    if(edit&&(!label||/[<>"'&]/.test(label))){msg.textContent=ui('请检查套装名称');return}
    if(edit&&label===row.label&&date.value===row.released){msg.textContent=ui('没有修改');return}
    const action=edit?ui('保存修正'):hidden?ui('恢复展示'):ui('撤下本套')
    const detail=edit?'\n→ '+label+' · '+date.value:'\n'+ui('图片、收藏和持有记录都会保留。')
    if(!confirm(action+'？\n'+person.selectedOptions[0].text+' · '+row.label+' · '+(row.released||'—')+detail))return
    busy=true
    const controls=box.querySelectorAll<HTMLInputElement>('button:enabled,input:enabled,select:enabled')
    controls.forEach(el=>el.disabled=true)
    msg.textContent=ui('读取中…')
    try{
     const result=await db.rpc('mirine_manage_series',{idx:row.idx,rev:row.rev,operation:op,label:edit?label:null,released:edit?date.value:null})
     if(!result.error&&result.data===row.rev+1){
      results.replaceChildren()
      add(results,'p',ui('已保存，刷新图鉴后生效。'))
      add(results,'button',ui('刷新图鉴')).onclick=()=>location.reload()
      return
     }
     msg.textContent=result.error?.message.includes('duplicate series')?ui('同日已有同名套装'):ui('请重新查询，核对最新状态。')
    }catch{msg.textContent=ui('请重新查询，核对最新状态。')}
    finally{busy=false;controls.forEach(el=>el.disabled=false);if(hidden)name.disabled=date.disabled=true}
   }
   toggle.onclick=()=>void submit(hidden?'restore':'archive')
   form.onsubmit=e=>{e.preventDefault();if(!hidden)void submit('edit')}
  }
  if(page)add(results,'button',ui('上一页')).onclick=()=>void list(page-1)
  if(data.length>10)add(results,'button',ui('下一页')).onclick=()=>void list(page+1)
 }
 person.onchange=state.onchange=()=>void list()
 search.oninput=()=>{version++;results.replaceChildren();clearTimeout(timer);timer=window.setTimeout(()=>void list(),300)}
 void list()
}
