import {ui} from "../lib/ui"
import type { SupabaseClient } from "@supabase/supabase-js";
type Client=SupabaseClient;
type Shot={pic?:string,frame?:number[],url?:string};
type Entry={i:number,n:number,c:string,name:string,date:string,official:string,shots:Shot[]};
const store="mirine-v1";
const base=new URL("../",location.href);
async function source(path:string){
 const res=await fetch(new URL(path,base));
 if(!res.ok) throw Error(`${ui("无法读取旧版")} `+path);
 return res.text();
}
export async function digest(blob:Blob){
 return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await blob.arrayBuffer())),x=>x.toString(16).padStart(2,"0")).join("");
}
function unpack(data:string){
 const [header,b64]=data.split(",");
 const type=header.includes("webp")?"image/webp":"image/jpeg";
 return new Blob([Uint8Array.from(atob(b64),x=>x.charCodeAt(0))],{type});
}
export function importButton(box:HTMLElement,client:Client){
 const button=document.createElement("button"),msg=document.createElement("p");
 button.textContent=ui("检查全员迁移进度");
 box.append(button,msg);
 let active=false;
 button.onclick=async()=>{
  if(active){active=false;button.disabled=true;msg.textContent=ui("正在暂停…");return}
  button.disabled=true;
  try{
   const members=await client.from("members").select("id,sort_order").order("sort_order");
   const probe=await client.from("photo_series").select("legacy_index").eq("legacy_index",0);
   if(probe.error||!probe.data?.length||members.data?.length!==11) throw Error(ui("请先确认 0004 已执行，且试点已发布。"));
   const html=await source("index.html");
   const entries:Entry[]=["const sets","const akariSets","const hinanoSets","const moekaSets",",extraSets"].flatMap(k=>JSON.parse(html.split(k+"=")[1].split("];")[0]+"]"));
   if(entries.length!==1674||new Set(entries.map(x=>x.i)).size!==1674)throw Error(ui("旧版目录已变化，请重新盘点。"));
   const todo=new Set(entries.map(e=>e.i));
   for(const member of members.data){
    const rows=await client.from("photo_series").select("legacy_index").eq("legacy_member",member.id);
    if(rows.error)throw rows.error;
    rows.data.forEach(r=>todo.delete(r.legacy_index));
   }
   if(!todo.size){msg.textContent=ui("1,674 套已导入。请刷新查看统计。");return}
   msg.textContent=`${ui("待迁移")} `+todo.size+` ${ui("套")}`;
   if(!confirm(`${ui("将按成员上传并公开旧版剩余")} `+todo.size+` ${ui("套。请保持本页打开，可暂停后继续。")}`))return;
   active=true;button.disabled=false;button.textContent=ui("暂停迁移");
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
       msg.textContent=m.id+` ${ui("· 已发布")} `+(1674-todo.size)+`${ui("/1674 套 · 云端文件")} `+known.size;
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
   else msg.textContent=`${ui("已暂停，剩余")} `+todo.size+` ${ui("套。")}`;
  }catch(e){msg.textContent=ui("未完成，可重新检查续传。")+(e instanceof Error?e.message:ui("请确认 0004 和网络状态。"))}
  finally{active=false;button.disabled=false;button.textContent=ui("检查全员迁移进度")}
 };
}
