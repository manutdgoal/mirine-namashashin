import {monitor} from "./health"
import type {SupabaseClient} from '@supabase/supabase-js'
import {ui} from '../lib/ui'

type Gap={name:string,rows:{title:string,key:string}[]}
type Gallery={audit:()=>void,people:()=>void,quality:()=>void,manage:()=>void,gaps:()=>Gap[],offer:(key:string)=>void,review:()=>void,past:()=>void,news:()=>void,credits:()=>void}
let gallery:Gallery|undefined
export function connectGallery(actions:Gallery){
 gallery=actions
 document.dispatchEvent(new Event('adminready'))
}

function add<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement,tag:K,label=''){
 const node=document.createElement(tag)
 node.textContent=label
 parent.append(node)
 return node
}
export function dashboard(details:HTMLDetailsElement,client:SupabaseClient){
 const body=details.querySelector('div')!
 let request=0
 const valid=(n:number)=>n===request&&details.open&&details.isConnected
 async function draw(){
  const n=++request
  body.replaceChildren()
  if(!valid(n))return
  body.textContent=ui('读取中…')
  try{
   const check=await client.rpc('is_admin')
   if(!valid(n))return
   if(check.error||check.data!==true){body.textContent=ui('无法确认管理员权限，请刷新页面。');return}
   const since=new Date(Date.now()-7*86400000).toISOString()
   const head=(table:string)=>client.from(table).select('*',{count:'exact',head:true})
   const members=()=>head('user_roles').eq('role','member')
   const submissions=()=>head('submissions').eq('payload->>v','4')
   const labels=[ui('会员人数'),ui('近7天新增会员'),ui('待审核投稿'),ui('近7天投稿'),ui('已发布写真'),ui('近7天审核记录')]
   const totals=await Promise.all([members(),members().gte('granted_at',since),submissions().eq('status','pending'),submissions().gte('created_at',since),head('photos').eq('status','published'),head('moderation_logs').gte('created_at',since)])
   if(!valid(n))return
   body.replaceChildren()
   const grid=add(body,'section')
   grid.className='metrics'
   totals.forEach(({count,error},i)=>{
    const cell=add(grid,'article')
    add(cell,'span',labels[i])
    add(cell,'strong',error||count==null?ui('读取失败'):count.toLocaleString())
   })
   const refresh=add(body,'button',ui('刷新统计')+' · '+new Date().toTimeString().slice(0,5))
   refresh.className='link'
   refresh.onclick=draw
   void monitor(body,client)
   const tools=add(body,'section')
   function render(){
    const api=gallery
    if(!valid(n))return
    if(!api){tools.textContent=ui('图鉴未就绪，请稍后刷新统计');return}
    tools.replaceChildren()
    function go(parent:HTMLElement,label:string,action:()=>void){
     const b=add(parent,'button',label)
     b.type='button'
     b.onclick=()=>{
      const root=body.getRootNode()
      if(root instanceof ShadowRoot)root.host.closest('dialog')?.close()
      action()
     }
    }
    const nav=add(tools,'section')
    nav.className='ops'
    go(nav,ui('审核台'),api.review)
    go(nav,ui('新品审核'),api.news)
    go(nav,ui('审核历史'),api.past)
    go(nav,ui('贡献榜'),api.credits)
    go(nav,ui('图片检查'),api.quality)
    go(nav,ui('用户管理'),api.people)
    go(nav,ui('操作日志'),api.audit)
    go(nav,ui('套装管理'),api.manage)
    const groups=api.gaps().filter(x=>x.rows.length).sort((a,b)=>b.rows.length-a.rows.length)
    add(tools,'h3',ui('待补单图')+' · '+groups.reduce((s,g)=>s+g.rows.length,0))
    if(!groups.length)add(tools,'small',ui('暂无记录。'))
    for(const group of groups){
     const fold=add(tools,'details')
     fold.className='gap'
     add(fold,'summary',group.name+' · '+group.rows.length)
     fold.ontoggle=()=>{
      fold.querySelector('section')?.remove()
      if(!fold.open)return
      const list=add(fold,'section')
      for(const row of group.rows)go(list,row.title,()=>api.offer(row.key))
     }
    }
   }
   render()
   if(!gallery&&document.querySelector('#cloudProfile'))document.addEventListener('adminready',render,{once:true})
  }catch{if(valid(n)){body.textContent=ui('读取失败，请重试。');add(body,'button',ui('重试')).onclick=draw}}
 }
 details.ontoggle=draw
}
