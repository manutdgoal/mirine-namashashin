import type { SupabaseClient } from "@supabase/supabase-js";
type Client=SupabaseClient;
type Shot={pic?:string,frame?:number[],url?:string};
type Entry={i:number,n:number,c:string,name:string,date:string,official:string,shots:Shot[]};
const store="mirine-v1";
const base=new URL("../",location.href);
async function source(path:string){
 const res=await fetch(new URL(path,base));
 if(!res.ok) throw Error("无法读取旧版 "+path);
 return res.text();
}
async function digest(blob:Blob){
 return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await blob.arrayBuffer())),x=>x.toString(16).padStart(2,"0")).join("");
}
function unpack(data:string){
 const [header,b64]=data.split(",");
 const type=header.includes("webp")?"image/webp":"image/jpeg";
 return new Blob([Uint8Array.from(atob(b64),x=>x.charCodeAt(0))],{type});
}
export function importButton(box:HTMLElement,client:Client){
 const button=document.createElement("button"),msg=document.createElement("p");
 button.textContent="检查全员迁移进度";
 box.append(button,msg);
 let active=false;
 button.onclick=async()=>{
  if(active){active=false;button.disabled=true;msg.textContent="正在暂停…";return}
  button.disabled=true;
  try{
   const members=await client.from("members").select("id,sort_order").order("sort_order");
   const probe=await client.from("photo_series").select("legacy_index").eq("legacy_index",0);
   if(probe.error||!probe.data?.length||members.data?.length!==11) throw Error("请先确认 0004 已执行，且试点已发布。");
   const html=await source("index.html");
   const entries:Entry[]=["const sets","const akariSets","const hinanoSets","const moekaSets",",extraSets"].flatMap(k=>JSON.parse(html.split(k+"=")[1].split("];")[0]+"]"));
   if(entries.length!==1674||new Set(entries.map(x=>x.i)).size!==1674)throw Error("旧版目录已变化，请重新盘点。");
   const todo=new Set(entries.map(e=>e.i));
   for(const member of members.data){
    const rows=await client.from("photo_series").select("legacy_index").eq("legacy_member",member.id);
    if(rows.error)throw rows.error;
    rows.data.forEach(r=>todo.delete(r.legacy_index));
   }
   if(!todo.size){msg.textContent="1,674 套已导入。请刷新查看统计。";return}
   msg.textContent="待迁移 "+todo.size+" 套";
   if(!confirm("将按成员上传并公开旧版剩余 "+todo.size+" 套。请保持本页打开，可暂停后继续。"))return;
   active=true;button.disabled=false;button.textContent="暂停迁移";
   const bucket=client.storage.from(store);
   const known=new Set<string>();
   for(let offset=0;;offset+=500){
    const page=await bucket.list("",{limit:500,offset,sortBy:{column:"name",order:"asc"}});
    if(page.error)throw page.error;
    page.data.forEach(x=>known.add(x.name));
    if(page.data.length<500)break;
   }
   for(const m of members.data){
    const pending=entries.filter(e=>Math.floor(e.i/1000)===m.sort_order&&todo.has(e.i));
    if(!pending.length)continue;
    if(!active)break;
    const raw=await source(m.id+"-photos-v10.js");
    const images=JSON.parse(raw.slice(raw.indexOf("{"),raw.lastIndexOf("}")+1));
    while(active&&pending.length){
     const chunk=pending.splice(0,10);
     const blobs=new Map<string,Blob>();
     const items=await Promise.all(chunk.map(async({i,n,c,name,date,official,shots})=>{
      const files=await Promise.all(shots.map(async(a,slot)=>{
       if(!a.pic)return null;
       const b=unpack(images[a.pic]);
       const path=await digest(b)+(b.type==="image/webp"?".webp":".jpg");
       if(!known.has(path))blobs.set(path,b);
       return {slot,path,size:b.size,mime:b.type,frame:a.frame,url:a.url};
      }));
      return {i,n,c,name,date,official,files:files.filter(Boolean)};
     }));
     const queue=Array.from(blobs);
     const jobs=await Promise.allSettled(Array.from({length:4},async()=>{
      while(active&&queue.length){
       const [path,b]=queue.pop()!;
       const upload=await bucket.upload(path,b,{contentType:b.type,upsert:false});
       if(upload.error)throw upload.error;
       known.add(path);
       msg.textContent=m.id+" · 已发布 "+(1674-todo.size)+"/1674 套 · 云端文件 "+known.size;
      }
     }));
     const failed=jobs.find(x=>x.status==="rejected");
     if(failed)throw failed.reason;
     if(!active)break;
     const res=await client.rpc("import_v1_batch",{member_slug:m.id,items});
     if(res.error)throw res.error;
     chunk.forEach(x=>todo.delete(x.i));
    }
   }
   if(!todo.size)location.reload();
   else msg.textContent="已暂停，剩余 "+todo.size+" 套。";
  }catch(e){msg.textContent="未完成，可重新检查续传。"+(e instanceof Error?e.message:"请确认 0004 和网络状态。")}
  finally{active=false;button.disabled=false;button.textContent="检查全员迁移进度"}
 };
}
export async function catalog(client:Client){
 const section=document.querySelector<HTMLElement>(".shelf")!;
 const select=section.querySelector("select")!,status=section.querySelector("span")!,list=section.querySelector("#albums")!;
 const [prev,next]=section.querySelectorAll("button");
 const [query,missing]=section.querySelectorAll("input");
 const members=await client.from("members").select("id,name_ja").order("sort_order");
 if(!members.data?.length){status.textContent="目录读取失败，请刷新。";return}
 for(const m of members.data)select.add(new Option(m.name_ja,m.id));
 async function fetchRows(id:string){
  return client.from("photo_series").select("title,category,release_date,expected_count,photos(catalog_code,source_url,photo_assets(storage_bucket,object_path,crop_pct,sha256,variant))").eq("legacy_member",id).order("release_date",{ascending:false}).order("legacy_index");
 }
 let page=0,version=0;
 async function load(){
  const turn=++version;
  prev.disabled=next.disabled=query.disabled=missing.disabled=true;
  list.replaceChildren();status.textContent="读取中…";
  const {data,error}=await fetchRows(select.value);
  if(turn!==version)return;
  if(error){status.textContent="目录读取失败，请刷新。";return}
  query.disabled=missing.disabled=false;
  const normalize=(s:string)=>s.normalize("NFKC").toLowerCase().trim();
  function render(){
   const v=++version;
   list.replaceChildren();
   const rows=data!.filter(r=>(!missing.checked||r.photos.length<r.expected_count)&&normalize([r.title,r.category,r.release_date].join(" ")).includes(normalize(query.value)));
   const total=rows.reduce((n,r)=>n+r.photos.length,0);
   const absent=rows.reduce((n,r)=>n+r.expected_count,0)-total;
   const pages=Math.ceil(rows.length/6);
   status.textContent=rows.length?rows.length+" 套 · "+total+" 张 · 缺 "+absent+" 张　"+(page+1)+" / "+pages:"没有匹配的系列";
   prev.disabled=!page;next.disabled=page+1>=pages;
  const cache=new Map<string,Promise<ImageBitmap>>();
  for(const r of rows.slice(page*6,page*6+6)){
   const title=document.createElement("h3"),grid=document.createElement("div");
   title.textContent=r.title+" · "+r.release_date+"　"+r.photos.length+"/"+r.expected_count;
   const card=document.createElement("article");grid.className="shots";card.append(title,grid);list.append(card);if(r.photos.length<r.expected_count){title.className="partial";title.textContent+=" · 待补 "+(r.expected_count-r.photos.length)+" 张"}
   for(const photo of r.photos.sort((a,b)=>a.catalog_code.localeCompare(b.catalog_code))){
    const a=photo.photo_assets.find(x=>x.variant==="original");
    if(!a)continue;
    const cell=document.createElement("div"),btn=document.createElement("button");
    btn.textContent="加载中";btn.disabled=true;cell.append(btn);grid.append(cell);
    if(photo.source_url?.startsWith("https://")){
     const link=document.createElement("a");link.href=photo.source_url;link.target="_blank";link.rel="noopener noreferrer";link.textContent="图片来源 ↗";cell.append(link);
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
     btn.replaceChildren(canvas);btn.disabled=false;btn.setAttribute("aria-label","放大 "+photo.catalog_code);
     btn.onclick=()=>{
      const dlg=document.createElement("dialog");
      dlg.innerHTML='<form method="dialog"><button>关闭</button></form>';
      dlg.prepend(canvas);section.append(dlg);dlg.onclose=()=>{btn.append(canvas);dlg.remove()};dlg.showModal();
     };
    }
    paint().catch(()=>{btn.textContent="图片读取失败"});
   }
  }
  }
  query.oninput=missing.onchange=()=>{page=0;render()};
  prev.onclick=()=>{page--;render()};
  next.onclick=()=>{page++;render()};
  render();
 }
 select.onchange=()=>{page=0;void load()};
 await load();
}
