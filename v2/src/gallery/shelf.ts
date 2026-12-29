import {ui} from "../lib/ui"
import type {SupabaseClient} from "@supabase/supabase-js";
import {Collection,type Mark} from "./collection";
import {digest} from "./archive";

const el=<T extends HTMLElement>(selector:string)=>document.querySelector<T>(selector)!;
const normalize=(s:string)=>s.normalize("NFKC").trim().toLowerCase();
const sizes=[0,1,2,3,4,5,6,8];
const monthOf=(date:string|null)=>date?.slice(0,7)||ui("未定");
const monthTitle=(k:string)=>k===ui("未定")?k:k.replace("-"," 年 ")+" 月";
function button(text:string,fn:()=>void){
 const b=document.createElement("button");b.textContent=text;b.onclick=fn;return b;
}
export async function catalog(client:SupabaseClient){
 const section=el(".shelf"),select=el<HTMLSelectElement>("#member"),month=el<HTMLSelectElement>("#month"),mine=el<HTMLSelectElement>("#mine");
 const query=el<HTMLInputElement>("[type=search]"),missing=el<HTMLInputElement>("[type=checkbox]");
 const list=el("#albums"),status=el("#pages span"),feedback=el("#feedback"),progress=el("#progress"),more=el<HTMLButtonElement>("#more");
 let size=0,version=0,turn=0,limit=2;
 let collection=new Collection(client,"");
 let redraw=()=>{};
 const members=await client.from("members").select("id,name_ja").order("sort_order");
 if(!members.data?.length){status.textContent=ui("目录读取失败，请刷新。");return}
 for(const m of members.data)select.add(new Option(m.name_ja,m.id));
 const params=new URLSearchParams(location.search);
 if(members.data.some(m=>m.id===params.get("member")))select.value=params.get("member")!;
 const requested=Number(params.get("size"));
 size=sizes.includes(requested)?requested:0;
 query.value=(params.get("q")||"").slice(0,120);
 missing.checked=params.get("missing")==="1";
 let initialMonth=params.get("month");
 const download=el<HTMLButtonElement>("#export");
 el("#share").onclick=async()=>{
   const url=new URL(location.origin+location.pathname);
   url.searchParams.set("lang",document.documentElement.lang);
   url.searchParams.set("member",select.value);
   if(size)url.searchParams.set("size",String(size));
   if(month.value)url.searchParams.set("month",month.value);
   if(query.value)url.searchParams.set("q",query.value);
   if(missing.checked)url.searchParams.set("missing","1");
   try{await navigator.clipboard.writeText(url.href);feedback.textContent=ui("已复制公开筛选链接，不含个人收藏与持有状态。")}
   catch{prompt(ui("复制以下公开链接"),url.href)}
 };
 const chips=sizes.map(n=>button("",()=>{size=n;resetPage()}));
 el("#sizes").append(...chips);
 function resetPage(){limit=2;redraw()}
 function clear(){month.value=mine.value=query.value="";missing.checked=false;size=0;resetPage()}
 el("#clear").onclick=clear;
 query.oninput=month.onchange=missing.onchange=resetPage;
 mine.onchange=()=>{
  if(!collection.ready&&mine.value){mine.value="";el("#login").click();return}
  resetPage();
 };
 more.onclick=()=>{limit+=2;redraw()};
 const cache=new Map<string,Promise<ImageBitmap>>();
 const queue=new Map<Element,()=>void>();
 const lazy=new IntersectionObserver(entries=>{
  for(const e of entries)if(e.isIntersecting){
   lazy.unobserve(e.target);queue.get(e.target)?.();queue.delete(e.target);
  }
 },{rootMargin:"220px"});
 function empty(){
  version++;lazy.disconnect();queue.clear();list.replaceChildren();more.hidden=true;
 }
 function refreshUser(user:string){
  if(collection.user===user)return;
  feedback.textContent="";mine.value="";
  const current=collection=new Collection(client,user);
  redraw();
  if(user)setTimeout(()=>void current.read().then(()=>{
    if(current===collection)redraw()
  }).catch(()=>{if(current===collection)feedback.textContent=ui("个人记录读取失败，请刷新后重试。")}),0);
 }
 client.auth.onAuthStateChange((_,session)=>refreshUser(session?.user.id??""));
 async function load(){
  const request=++turn;
  redraw=()=>{};download.hidden=true;empty();progress.textContent="";status.textContent=ui("读取中…");
  month.options.length=1;month.value="";limit=2;
  const {data,error}=await client.from("photo_series").select("title,category,release_date,expected_count,photos(id,catalog_code,source_url,photo_assets(storage_bucket,object_path,crop_pct,sha256,variant))").eq("legacy_member",select.value).order("release_date",{ascending:false}).order("legacy_index");
  if(request!==turn)return;
  if(error){status.textContent=ui("目录读取失败，请刷新。");return}
  const dates=[...new Set(data.map(r=>monthOf(r.release_date)))];
  for(const k of dates)month.add(new Option(monthTitle(k),k));
  if(initialMonth&&dates.includes(initialMonth))month.value=initialMonth;
  initialMonth=null;
  download.onclick=()=>{
    if(!collection.ready)return;
    const csv=[[ui("成员"),ui("发布日期"),ui("系列"),ui("套数（张）"),ui("序号"),ui("图鉴状态"),ui("收藏"),ui("持有")]];
    for(const row of data){
      for(let i=0;i<row.expected_count;i++){
        const p=row.photos.find(x=>Number(x.catalog_code.split("-").pop())===i);
        csv.push([select.selectedOptions[0].text,row.release_date,row.title,String(row.expected_count),String(i+1),
          p?ui("有图"):ui("待补"),p?(collection.favorites.has(p.id)?ui("是"):ui("否")):"",p?(collection.owned_photos.has(p.id)?ui("是"):ui("否")):""]);
      }
    }
    const text=csv.map(line=>line.map(value=>'"'+String(value??"").replace(/^([\s]*[=+@-])/,"'$1").replace(/"/g,'""')+'"').join(",")).join("\r\n");
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob(["\ufeff"+text],{type:"text/csv;charset=utf-8"}));
    a.download="Mirine-"+select.value+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  };
  const all=data.flatMap(r=>r.photos);
  const expected=data.reduce((sum,r)=>sum+r.expected_count,0);
  function mark(table:Mark,ids:string[],label:string,off:string){
   const c=collection,active=c.ready&&ids.every(id=>c[table].has(id));
   const b=button(active?off:label,async()=>{
    if(!c.user){el("#login").click();return}
    if(!c.ready||c!==collection||c.pending.has(table))return;
    if(active&&table==="owned_photos"&&ids.some(id=>c.quantity(id)>1)&&!confirm(ui("取消持有会一并清除重复张数，确定继续？")))return;
    b.disabled=true;
    try{
     await c.change(table,ids,!active);
     if(c===collection){feedback.textContent="";redraw()}
    }catch{
     if(c===collection){b.disabled=false;feedback.textContent=ui("云端保存失败，请重试。");b.textContent=ui("重试")}
    }
   });
   b.setAttribute("aria-pressed",String(active));
   b.disabled=!!c.user&&!c.ready;
   b.className="mark";
   return b;
  }
  redraw=()=>{
   empty();const v=version;
   const c=collection,owned=c.owned_photos;
   download.hidden=!c.ready;
   const held=all.filter(p=>owned.has(p.id)).length;
   progress.textContent=c.ready?`${ui("该成员 · 收藏")} `+all.filter(p=>c.favorites.has(p.id)).length+` ${ui("张　持有")} `+held+" / "+expected+` ${ui("张　集齐")} `+data.filter(r=>r.photos.length===r.expected_count&&r.photos.every(p=>owned.has(p.id))).length+` ${ui("套")}`:c.user?ui("正在同步个人记录…"):ui("登录后可跨设备保存收藏和持有记录");
   const matches=data.filter(r=>{
    if(month.value&&monthOf(r.release_date)!==month.value)return false;
    if(missing.checked&&r.photos.length>=r.expected_count)return false;
    if(!normalize([r.title,r.category,r.release_date].join(" ")).includes(normalize(query.value)))return false;
    const done=r.photos.length===r.expected_count&&r.photos.every(p=>owned.has(p.id));
    switch(mine.value){
     case "favorites":return r.photos.some(p=>c.favorites.has(p.id));
     case "owned_photos":return r.photos.some(p=>owned.has(p.id));
     case "complete":return done;
     case "incomplete":return !done;
     default:return true;
    }
   });
   chips.forEach((b,i)=>{
    const n=sizes[i];b.textContent=(n?n+` ${ui("张")}`:ui("全部"))+" · "+(n?matches.filter(r=>r.expected_count===n).length:matches.length);
    b.setAttribute("aria-pressed",String(n===size));
   });
   const rows=matches.filter(r=>!size||r.expected_count===size);
   const total=rows.reduce((n,r)=>n+r.photos.length,0);
   const absent=rows.reduce((n,r)=>n+r.expected_count,0)-total;
   status.textContent=rows.length?rows.length+` ${ui("套 ·")} `+total+` ${ui("张 · 缺")} `+absent+` ${ui("张")}`:ui("没有匹配的系列");
   const months=[...new Set(rows.map(r=>monthOf(r.release_date)))];
   more.hidden=months.length<=limit;
   for(const k of months.slice(0,limit)){
    const group=rows.filter(r=>monthOf(r.release_date)===k);
    const heading=document.createElement("h2");
    heading.textContent=monthTitle(k)+"　·　"+group.length+` ${ui("套")}`;list.append(heading);
    for(const r of group){
     const card=document.createElement("article"),title=document.createElement("h3"),grid=document.createElement("div");
     title.textContent=r.title;
     const meta=document.createElement("div");meta.className="meta";
     meta.textContent=[r.release_date,r.category,r.expected_count+` ${ui("张套")}`,r.expected_count>r.photos.length?`${ui("待补")} `+(r.expected_count-r.photos.length):""].filter(Boolean).join(" · ");
     const ids=r.photos.map(p=>p.id);
     grid.className="shots";grid.dataset.size=String(r.expected_count);
     card.append(title,meta,grid);list.append(card);
     const slots=new Map(r.photos.map(p=>[Number(p.catalog_code.split("-").pop()),p]));
     for(let slot=0;slot<r.expected_count;slot++){
      const photo=slots.get(slot);
      if(!photo){const gap=document.createElement("div");gap.className="gap";gap.textContent=`${ui("待补图")} `+(slot+1);grid.append(gap);continue}
      const a=photo.photo_assets.find(x=>x.variant==="original");
      if(!a)continue;
      const cell=document.createElement("div"),btn=document.createElement("button");
      btn.className="view";btn.textContent=ui("加载中");btn.disabled=true;cell.append(btn);grid.append(cell);
      const marks=document.createElement("div");marks.className="marks";
      marks.append(mark("favorites",[photo.id],ui("♡ 收藏"),ui("♥ 收藏")),mark("owned_photos",[photo.id],ui("持有"),ui("✓ 持有")));cell.append(marks);
    if(photo.source_url?.startsWith("https://")){
     const link=document.createElement("a");link.href=photo.source_url;link.target="_blank";link.rel="noopener noreferrer";link.textContent=ui("图片来源 ↗");cell.append(link);
    }
    async function paint(){
     if(!a)return;
     const path=a.object_path;
     if(!cache.has(path))cache.set(path,(async()=>{
      const file=await client.storage.from(a.storage_bucket).download(path);
      if(!file.data||await digest(file.data)!==a.sha256)throw Error();
      return createImageBitmap(file.data);
     })());
     const im=await cache.get(path)!;
     if(v!==version)return;
     const [x,y,right,bottom]=a.crop_pct??[0,0,100,100];
     const canvas=document.createElement("canvas");
     const w=(right-x)*im.width/100,h=(bottom-y)*im.height/100;
     canvas.width=Math.round(w);canvas.height=Math.round(h);
     canvas.getContext("2d")!.drawImage(im,x*im.width/100,y*im.height/100,w,h,0,0,canvas.width,canvas.height);
     btn.replaceChildren(canvas);btn.disabled=false;btn.setAttribute("aria-label",`${ui("放大")} `+photo!.catalog_code);
     btn.onclick=()=>{
      const dlg=document.createElement("dialog");
      dlg.innerHTML=`<form method="dialog"><button>${ui("关闭")}</button></form>`;
      dlg.prepend(canvas);section.append(dlg);dlg.onclose=()=>{btn.append(canvas);dlg.remove()};dlg.showModal();
     };
    }
      const start=()=>{btn.disabled=true;paint().catch(()=>{cache.delete(a.object_path);btn.textContent=ui("重新加载");btn.disabled=false;btn.onclick=start})};
      queue.set(btn,start);lazy.observe(btn);
     }
     if(ids.length>1&&ids.length===r.expected_count)card.append(mark("owned_photos",ids,ui("标记整套持有"),ui("取消整套持有")));
    }
   }
   while(cache.size>96)cache.delete(cache.keys().next().value!);
  };
  redraw();
 }
 select.onchange=()=>void load();
 await load();
}
