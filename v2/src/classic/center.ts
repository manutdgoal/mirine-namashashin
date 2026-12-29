import {ui} from "../lib/ui"
import type {SupabaseClient} from '@supabase/supabase-js'
import css from './center.css?inline'
type Member={slug:string,name:string}
type Row={member:Member,i:number,date:string,title:string,liked:boolean,slots:{label:string,got:boolean,qty:number,local:boolean}[]}
type Snapshot={members:Member[],rows:Row[],open:(id:number)=>void}
export function installCenter(host:ShadowRoot,auth:HTMLDialogElement,db:SupabaseClient,id:string,read:()=>Snapshot|null){
 const entry=document.createElement('button')
 entry.textContent=ui("个人收藏中心  →")
 entry.id='collectionEntry'
 entry.style.cssText='background:#f2ebfb;color:#644189;font:600 16px system-ui;border:none;border-radius:16px;padding:16px;width:85%;margin:8px 0 10px'
 host.querySelector('#account')!.before(entry)
 const dialog=document.createElement('dialog')
 dialog.style.cssText='width:min(820px,96vw);max-height:90dvh;padding:0;border:none;border-radius:22px;overflow:auto;background:white'
 dialog.setAttribute('aria-label',ui("个人收藏中心"))
 document.body.append(dialog)
 const shell=document.createElement('div')
 dialog.append(shell)
 const root=shell.attachShadow({mode:'open'})
 const markup=()=>`<style>${css}</style>
 <header><strong>${ui("个人收藏中心")}</strong><button id="back">${ui("返回账号")}</button></header>
 <section><details id="edit"><summary>${ui("个人资料")}</summary>
 <form><label>${ui("昵称")}<input required maxlength="60" id="nick"></label>
 <label>${ui("头像")}<select id="icon"></select></label><label>${ui("推し成员")}<select id="oshi"><option value="">${ui("未设置")}</option></select></label>
 <button id="save" disabled>${ui("保存")}</button></form></details><small role="status"></small>
 <div id="total"></div><details><summary>${ui("查看各成员收集进度")}</summary><div id="progress"></div></details>
 <div class="tools"><select aria-label="${ui("成员")}" id="member"><option value="">${ui("全部成员")}</option></select>
 <select aria-label="${ui("清单")}" id="mode"><option>${ui("我的收藏")}</option><option>${ui("我的持有")}</option><option>${ui("已集齐")}</option><option>${ui("收集中")}</option><option>${ui("缺卡清单")}</option><option>${ui("全部套装")}</option><option>${ui("只差一款")}</option><option>${ui("有重复")}</option><option>${ui("交换候选")}</option></select>
 <input type="search" placeholder="${ui("搜索套装或月份")}" aria-label="${ui("搜索")}" id="query"><button id="csv">${ui("导出 CSV")}</button></div>
 <div class="quick"><button data-mode="6">${ui("只差一款")}</button><button data-mode="7">${ui("有重复")}</button><button data-mode="8">${ui("交换清单")}</button></div>
 <details id="draft"><summary>${ui("编辑并复制清单")}</summary>
 <p>${ui("按当前筛选生成。每款留 1 张，其余列为可出。请核对求换内容，修改筛选后会重新生成。不会自动发布。")}</p>
 <textarea aria-label="${ui("交换清单")}" rows="7"></textarea><button id="copy">${ui("复制文字")}</button> <span role="status" id="result"></span></details>
 <small id="note"></small><div id="rows"></div><button id="more">${ui("显示更多")}</button>
 <p>${ui("按图鉴全部款式计算，含待补图位置。带 * 的位置仅在本机记录。其他设备的变更请刷新后查看。")}</p></section>`
 root.innerHTML=markup()
 // Bind the initial shell only, before profile data or catalog entries are inserted.
 const fixed: Array<(node:Node)=>void>=[]
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT)
 for(let node=walker.nextNode();node;node=walker.nextNode()){
  const target=node
  fixed.push(source=>{
   if(target instanceof Text)target.data=source.textContent||''
   else if(target instanceof HTMLElement&&source instanceof HTMLElement)for(const key of ['aria-label','placeholder']){
    if(source.hasAttribute(key))target.setAttribute(key,source.getAttribute(key)!)
   }
  })
 }
 document.addEventListener('albumlanguage',()=>{
  const shell=document.createElement('template')
  shell.innerHTML=markup()
  const source=document.createTreeWalker(shell.content,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT)
  for(const update of fixed)update(source.nextNode()!)
  entry.textContent=ui('个人收藏中心  →')
  dialog.setAttribute('aria-label',ui('个人收藏中心'))
  status.textContent=''
  if(!save.disabled)identity()
 })
 const el=(s:string)=>root.querySelector<HTMLElement>(s)!
 const select=(s:string)=>root.querySelector<HTMLSelectElement>(s)!
 const nick=root.querySelector<HTMLInputElement>('#nick')!,icon=select('#icon'),oshi=select('#oshi'),member=select('#member'),mode=select('#mode'),query=root.querySelector<HTMLInputElement>('#query')!
 const save=root.querySelector<HTMLButtonElement>('#save')!
 const icons=['🌸','🌙','💎','🦋','🌻','🍀','🐈','🎀']
 icons.forEach(v=>icon.add(new Option(v,v)))
 el('#back').onclick=()=>dialog.close()
 let data:Snapshot,filtered:Row[]=[],limit=30
 const count=(r:Row)=>r.slots.filter(s=>s.got).length
 const labels=(r:Row,got:boolean)=>r.slots.filter(s=>s.got===got).map(s=>s.label+(s.local?'*':'')).join('、')
 const extras=(r:Row)=>r.slots.filter(s=>s.qty>1).map(s=>s.label+' ×'+(s.qty-1)).join('、')
 const draft=root.querySelector<HTMLDetailsElement>('#draft')!,text=root.querySelector<HTMLTextAreaElement>('textarea')!
 function compose(){
  const lines:string[]=[]
  for(const r of filtered){
   const give=extras(r),want=r.slots.filter(s=>!s.got).map(s=>s.label).join('、')
   if(!give&&!want)continue
   lines.push([r.member.name+' · '+r.title+' '+r.date,give?ui("出：")+give:'',want?ui("求：")+want:''].filter(Boolean).join('\n'))
  }
  text.value=lines.join('\n\n')
  text.placeholder=ui("暂无可交换或缺少的款式")
  root.querySelector<HTMLButtonElement>('#copy')!.disabled=!text.value
  el('#result').textContent=''
 }
 let dirty=true
 draft.ontoggle=()=>{if(draft.open&&dirty){compose();dirty=false}}
 el('#copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(text.value);el('#result').textContent=ui("已复制")}
  catch{text.focus();text.select();el('#result').textContent=ui("请手动复制选中文字")}
 }
 for(const b of root.querySelectorAll<HTMLButtonElement>('[data-mode]'))b.onclick=()=>{
  mode.selectedIndex=Number(b.dataset.mode);limit=30;draft.open=mode.selectedIndex===8;render()
 }
 function stats(rows:Row[]){
  const n=rows.reduce((a,r)=>a+count(r),0),total=rows.reduce((a,r)=>a+r.slots.length,0)
  return {n,total,percent:total?(100*n/total).toFixed(1)+'%':'—',complete:rows.filter(r=>count(r)===r.slots.length).length}
 }
 function render(){
  const rows=data.rows.filter(r=>!member.value||r.member.slug===member.value)
  const s=stats(rows)
  el('#total').innerHTML='<b>'+s.percent+`</b> ${ui("持有")} `+s.n+' / '+s.total+` ${ui("款　集齐")} `+s.complete+' / '+rows.length+` ${ui("套　重复")} `+rows.reduce((n,r)=>n+r.slots.reduce((a,x)=>a+Math.max(0,x.qty-1),0),0)+` ${ui("张")}`
  const i=mode.selectedIndex,q=query.value.trim().toLowerCase()
  filtered=rows.filter(r=>{
   const n=count(r),all=n===r.slots.length
   const extra=r.slots.some(s=>s.qty>1)
   return [r.liked,n>0,all,n>0&&!all,!all,true,n>0&&n===r.slots.length-1,extra,extra||n>0&&!all][i]&&(r.title+r.date+r.member.name).toLowerCase().includes(q)
  })
  dirty=!draft.open
  if(draft.open)compose()
  for(const b of root.querySelectorAll<HTMLButtonElement>('[data-mode]'))b.setAttribute('aria-pressed',String(Number(b.dataset.mode)===i))
  const list=el('#rows')
  list.replaceChildren()
  el('#note').textContent=filtered.length?filtered.length+` ${ui("套 · 点击套装查看详情，导出包含全部筛选结果")}`:ui("暂无符合条件的套装")
  root.querySelector<HTMLButtonElement>('#csv')!.disabled=!filtered.length
  for(const r of filtered.slice(0,limit)){
   const b=document.createElement('button'),title=document.createElement('strong'),sub=document.createElement('small')
   title.textContent=(r.liked?'♥  ':'')+r.member.name+' · '+r.title
   const missing=labels(r,false)
   sub.textContent=r.date+'　'+count(r)+' / '+r.slots.length+'　'+(missing?`${ui("缺")} `+missing:ui("已集齐 ✓"))+(extras(r)?`　${ui("多出")} `+extras(r):'')
   b.append(title,sub)
   b.onclick=()=>{dialog.close();auth.close();data.open(r.i)}
   list.append(b)
  }
  el('#more').hidden=limit>=filtered.length
 }
 for(const c of [member,mode,query])c.oninput=()=>{if(c===mode)draft.open=mode.selectedIndex===8;limit=30;render()}
 el('#more').onclick=()=>{const edited=text.value;limit+=30;render();text.value=edited}
 el('#csv').onclick=()=>{
  const lines=[[ui("成员"),ui("发行日期"),ui("套装"),ui("已收藏"),ui("已持有"),ui("缺卡"),ui("已集齐"),ui("重复张数（已留一张）")],...filtered.map(r=>[r.member.name,r.date,r.title,r.liked?ui("是"):ui("否"),labels(r,true),labels(r,false),count(r)===r.slots.length?ui("是"):ui("否"),extras(r)])]
  const csv=lines.map(l=>l.map(v=>'"'+(/^[\s]*[=+@-]/.test(v)?"'":'')+v.replaceAll('"','""')+'"').join(',')).join('\r\n')
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}))
  a.download='Mirine-'+mode.value+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 }
 const status=el('small[role]')
 function identity(){el('#edit summary').textContent=icon.value+' '+nick.value+(oshi.value?' · 推し '+oshi.selectedOptions[0].text:'')+`　${ui("编辑资料")}`}
 async function profile(){
  const [p,u]=await Promise.all([db.from('profiles').select('display_name').eq('id',id).single(),db.auth.getUser()])
  if(!p.data||u.data.user?.id!==id)throw Error()
  const meta=u.data.user.user_metadata||{}
  nick.value=p.data.display_name
  icon.value=icons.includes(meta.mirine_icon)?meta.mirine_icon:icons[0]
  oshi.value=meta.mirine_oshi||''
  if(oshi.selectedIndex<0)oshi.selectedIndex=0
  identity();save.disabled=false
 }
 root.querySelector('form')!.onsubmit=async e=>{
  e.preventDefault()
  if(!nick.value.trim()){status.textContent=ui("请输入昵称");return}
  save.disabled=true;status.textContent=ui("保存中…")
  try{
   const p=await db.from('profiles').update({display_name:nick.value.trim()}).eq('id',id).select('id').single()
   if(p.error)throw p.error
   const u=await db.auth.updateUser({data:{mirine_icon:icon.value,mirine_oshi:oshi.value}})
   if(u.error){status.textContent=ui("昵称已保存，头像和推し未保存，请重试");return}
   identity();status.textContent=ui("个人资料已保存")
  }catch{status.textContent=ui("保存失败，请重试")}finally{save.disabled=false}
 }
 function open(slug=''){
  const snap=read()
  if(!snap){entry.textContent=ui("同步未完成，请稍后重试或刷新");return}
  data=snap
  entry.textContent=ui("个人收藏中心  →")
  data.rows.sort((a,b)=>b.date.localeCompare(a.date))
  const progress=el('#progress')
  progress.replaceChildren()
  for(const m of data.members){
   if(member.options.length<=data.members.length){member.add(new Option(m.name,m.slug));oshi.add(new Option(m.name,m.slug))}
   const s=stats(data.rows.filter(r=>r.member.slug===m.slug))
   const b=document.createElement('button'),bar=document.createElement('progress')
   bar.max=s.total||1;bar.value=s.n
   b.textContent=m.name+'　'+s.percent+' · '+s.n+'/'+s.total+` ${ui("款")}`
   b.append(bar);b.onclick=()=>{member.value=m.slug;limit=30;render();progress.closest('details')!.open=false}
   progress.append(b)
  }
  el('#back').textContent=auth.open?ui("返回账号"):ui("返回图鉴")
  if(slug){member.value=slug;query.value='';mode.selectedIndex=8;limit=30;draft.open=true}
  render();dialog.showModal();dialog.scrollTop=0
  if(save.disabled&&!status.textContent)void profile().catch(()=>{status.textContent=ui("资料读取失败，请刷新后再试。")})
 }
 entry.onclick=()=>open()
 return open
}
