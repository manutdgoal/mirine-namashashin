import type {SupabaseClient} from '@supabase/supabase-js'
import {ui} from '../lib/ui'
import {localDate} from './contributors'

type RecordRow={
 kind:'series'|'review'|'users'|'release',stamp:string,actor:string|null,operator_name:string|null,
 operation:string,subject:string,rev:number,caption:string,note:string|null,
 info:Record<string,string>,can_undo:boolean
}
function node<K extends keyof HTMLElementTagNameMap>(box:HTMLElement,tag:K,text=''){
 const e=document.createElement(tag);e.textContent=text;box.append(e);return e
}
export function activity(body:HTMLElement,db:SupabaseClient,title:(slot:string)=>string){
 const labels:Record<string,string>={all:ui('全部记录'),series:ui('套装管理'),users:ui('用户管理'),review:ui('投稿审核'),release:ui('新品审核')}
 const actions:Record<string,string>={edit:ui('修改套装'),archive:ui('撤下本套'),restore:ui('恢复展示'),undo:ui('撤销变更'),
  pause:ui('暂停投稿'),resume:ui('恢复投稿'),approved:ui('已通过'),rejected:ui('已驳回'),needs_changes:ui('请修改'),
  publish:ui('已收录'),dismiss:ui('不收录此线索')}
 const filters=node(body,'section');filters.className='peopleFilters'
 const search=node(filters,'input');search.type='search';search.placeholder=ui('名称、编号或操作人');search.maxLength=100
 search.setAttribute('aria-label',search.placeholder)
 const kind=node(filters,'select');kind.setAttribute('aria-label',ui('操作日志'))
 for(const [value,text] of Object.entries(labels))node(kind,'option',text).value=value
 const banner=node(body,'p');banner.setAttribute('role','status')
 const results=node(body,'section')
 let seq=0,timer=0,busy=false
 async function read(page=0,feedback=''){
  clearTimeout(timer)
  const version=++seq
  if(!body.isConnected)return
  results.replaceChildren()
  banner.textContent=ui('读取中…')
  const {data,error}=await db.rpc('mirine_activity',{category:kind.value,keyword:search.value.trim(),page_no:page}).abortSignal(AbortSignal.timeout(12000))
  if(version!==seq||!body.isConnected)return
  if(error||!Array.isArray(data)){
   banner.textContent=error?.code==='PGRST202'?ui('请先执行 0010 数据库升级'):ui('读取失败，请重试。')
   node(results,'button',ui('重试')).onclick=()=>void read(page)
   return
  }
  banner.textContent=feedback||(!data.length?ui('暂无记录。'):ui('仅最新套装变更和生效中的投稿限制可撤销。'))
  if(feedback)node(results,'button',ui('刷新图鉴')).onclick=()=>location.reload()
  for(const row of data.slice(0,10) as RecordRow[]){
   const card=node(results,'details');card.className='auditRow'
   const head=node(card,'summary',labels[row.kind]+' · '+actions[row.operation])
   node(head,'small',row.caption)
   node(head,'small',localDate(row.stamp))
   node(card,'p',ui('操作人')+' · '+(row.operator_name||'—')+(row.actor?' #'+row.actor.slice(0,8):''))
   const series=row.kind==='series'
   const state=(key:string)=>[row.info[key+'_title'],row.info[key+'_date'],row.info[key+'_state']==='published'?ui('展示中'):ui('已撤下')].join(' · ')
   if(series){
    node(card,'p',ui('变更前')+' · '+state('old'))
    node(card,'p',ui('变更后')+' · '+state('new'))
   }
   if(row.info.slot)node(card,'p',title(row.info.slot))
   if(row.info.until)node(card,'p',ui('自动恢复时间')+' · '+localDate(row.info.until))
   if(row.note)node(card,'p',row.note)
   if(!row.can_undo||(!series&&row.operation!=='pause'))continue
   const action=series?ui('撤销变更'):ui('恢复投稿')
   const preview=series?state('new')+'\n→ '+state('old'):ui('恢复投稿')
   const form=node(card,'form')
   const note=node(node(form,'label',ui('内部原因（2～200字）')),'textarea')
   note.required=true;note.minLength=2;note.maxLength=200
   node(form,'button',action).type='submit'
   const hint=node(form,'small');hint.setAttribute('role','status')
   form.onsubmit=async event=>{
    event.preventDefault()
    if(busy)return
    const reason=note.value.trim()
    if(reason.length<2){hint.textContent=ui('内部原因（2～200字）');return}
    if(!confirm([action+'？',row.caption,preview,reason].join('\n')))return
    busy=true
    const controls=body.querySelectorAll<HTMLInputElement>('input,textarea,select,button')
    controls.forEach(x=>x.disabled=true)
    hint.textContent=ui('读取中…')
    try{
     const args={target:row.subject,expected:row.rev}
     const req=series?db.rpc('mirine_undo_series',{...args,reason}):db.rpc('mirine_set_pause',{...args,days:0,note:reason})
     const res=await req.abortSignal(AbortSignal.timeout(15000))
     if(res.error||!Number.isSafeInteger(res.data))throw Error()
     await read(0,series?ui('已保存，刷新图鉴后生效。'):ui('恢复投稿')+' ✓')
     body.closest('dialog')?.scrollTo(0,0)
    }catch{
     hint.textContent=ui('请重新查询，核对最新状态。')
     node(card,'button',ui('重新查询')).onclick=()=>void read(page)
    }finally{busy=false;controls.forEach(x=>x.disabled=false)}
   }
  }
  function move(p:number){void read(p);body.closest('dialog')?.scrollTo(0,0)}
  if(page)node(results,'button',ui('上一页')).onclick=()=>move(page-1)
  if(data.length>10)node(results,'button',ui('下一页')).onclick=()=>move(page+1)
 }
 kind.onchange=()=>void read()
 search.oninput=()=>{seq++;results.replaceChildren();clearTimeout(timer);timer=window.setTimeout(()=>void read(),300)}
 void read()
}
