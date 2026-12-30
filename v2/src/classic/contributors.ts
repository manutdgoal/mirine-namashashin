import type {SupabaseClient} from '@supabase/supabase-js'
import {ui} from '../lib/ui'
type EventRow={status:string,slot:string,credit:string,created_at:string}
type Person={id:string,display_name:string,username:string|null,created_at:string,kind:string,rev:number,deadline:string|null,reason:string|null,recorded:string|null,stats:Record<string,number>,recent:EventRow[]}
function add<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement,tag:K,value=''){
 const el=document.createElement(tag)
 el.textContent=value
 parent.append(el)
 return el
}
export const localDate=(s:string)=>new Date(s).toLocaleString(document.documentElement.lang,{dateStyle:'medium',timeStyle:'short'})
export function contributors(body:HTMLElement,db:SupabaseClient,title:(key:string)=>string,states:Record<string,string>,initial=''){
 const filters=add(body,'section');filters.className='peopleFilters'
 const search=add(filters,'input');search.type='search';search.maxLength=100;search.value=initial
 search.placeholder=ui('昵称、署名或用户编号');search.setAttribute('aria-label',search.placeholder)
 const scope=add(filters,'select');scope.setAttribute('aria-label',ui('用户管理'))
 add(scope,'option',ui('全部用户')).value='all'
 add(scope,'option',ui('有投稿')).value='posted'
 add(scope,'option',ui('已暂停投稿')).value='paused'
 const status=add(body,'p');status.setAttribute('role','status')
 const results=add(body,'section')
 let generation=0,timer=0,busy=false
 async function list(page=0,feedback=''){
  clearTimeout(timer)
  const version=++generation
  if(!body.isConnected)return
  results.replaceChildren()
  status.textContent=ui('读取中…')
  const {data,error}=await db.rpc('mirine_contributors',{keyword:search.value.trim(),scope:scope.value,page_no:page}).abortSignal(AbortSignal.timeout(12000))
  if(version!==generation||!body.isConnected)return
  if(error||!Array.isArray(data)){
   status.textContent=error?.code==='PGRST202'?ui('请先执行 0008 数据库升级'):ui('读取失败，请重试。')
   add(results,'button',ui('重试')).onclick=()=>void list(page)
   return
  }
  if(!data.length&&page){void list(page-1,feedback);return}
  status.textContent=feedback||(!data.length?ui('暂无记录。'):'')
  for(const row of data.slice(0,10) as Person[]){
   const card=add(results,'details');card.className='personRow'
   const code='#'+row.id.slice(0,8)
   const name=row.display_name+(row.username?' @'+row.username:'')
   const head=add(card,'summary',name+' · '+code)
   const role=row.kind==='admin'?ui('管理员'):row.kind==='reviewer'?ui('审核员'):ui('普通会员')
   add(head,'small',[row.deadline?ui('已暂停投稿'):role,ui('投稿')+' '+row.stats.total,ui('已通过')+' '+row.stats.approved].join(' · '))
   if(row.deadline)card.classList.add('paused')
   add(card,'small',ui('注册时间')+' · '+localDate(row.created_at))
   add(card,'p',Object.entries(states).map(([k,v])=>v+' '+(row.stats[k]||0)).join(' · '))
   if(row.recent.length){
    add(card,'b',ui('最近投稿（最多10条）'))
    for(const item of row.recent){
     const line=add(card,'article',title(item.slot))
     add(line,'small',item.created_at.slice(0,10)+' · '+item.credit+' · '+states[item.status])
    }
   }
   if(row.recorded)add(card,'p',ui('上次处理')+' · '+localDate(row.recorded)+' · '+row.reason)
   if(row.deadline)add(card,'b',ui('自动恢复时间')+' · '+localDate(row.deadline))
   if(row.kind!=='member')continue
   const action=row.deadline?ui('恢复投稿'):ui('暂停投稿')
   const section=add(card,'details')
   add(section,'summary',action)
   add(section,'small',ui('只影响新投稿。登录、收藏和已有投稿均保留。'))
   const form=add(section,'form')
   const days=add(form,'select');days.setAttribute('aria-label',ui('暂停时长'))
   days.hidden=!!row.deadline
   for(const n of [1,7,30])add(days,'option',n+' '+ui('天')).value=String(n)
   const note=add(add(form,'label',ui('内部原因（2～200字）')),'textarea')
   note.required=true;note.minLength=2;note.maxLength=200
   const submit=add(form,'button',action);submit.type='submit'
   const hint=add(form,'small');hint.setAttribute('role','status')
   form.onsubmit=async e=>{
    e.preventDefault()
    if(busy)return
    const reason=note.value.trim()
    if(reason.length<2){hint.textContent=ui('内部原因（2～200字）');return}
    const duration=row.deadline?0:Number(days.value)
    if(!confirm([name+' '+code,action+(duration?' · '+duration+' '+ui('天'):''),reason].join('\n')))return
    busy=true
    const inputs=body.querySelectorAll<HTMLInputElement>('input,select,textarea,button')
    inputs.forEach(x=>x.disabled=true)
    hint.textContent=ui('读取中…')
    try{
     const result=await db.rpc('mirine_set_pause',{target:row.id,expected:row.rev,days:duration,note:reason}).abortSignal(AbortSignal.timeout(15000))
     if(result.error||!Number.isSafeInteger(result.data))throw Error()
     await list(page,code+' · '+action+' ✓')
    }catch{
     hint.textContent=ui('请重新查询，核对最新状态。')
     add(form,'button',ui('重新查询')).onclick=e=>{e.preventDefault();void list(page)}
    }finally{inputs.forEach(x=>x.disabled=false);busy=false}
   }
  }
  if(page)add(results,'button',ui('上一页')).onclick=()=>void list(page-1)
  if(data.length>10)add(results,'button',ui('下一页')).onclick=()=>void list(page+1)
 }
 search.oninput=()=>{generation++;results.replaceChildren();clearTimeout(timer);timer=window.setTimeout(()=>void list(),300)}
 scope.onchange=()=>void list()
 void list()
}
