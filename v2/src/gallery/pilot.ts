import {ui} from "../lib/ui"
import type { SupabaseClient } from "@supabase/supabase-js";
type Asset = {name:string,sha:string,variant:string,code:string,source:string};
type SetInfo = {title:string,date:string,url:string,files:Asset[]};
const root = import.meta.env.BASE_URL+"pilot/";
const bucket = "mirine-pilot";
const manifest = async ():Promise<SetInfo> => (await fetch(root+"manifest.json")).json();
async function checked(blob:Blob, hash:string) {
  const digest = await crypto.subtle.digest("SHA-256",await blob.arrayBuffer());
  if (Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("")!==hash)
    throw Error(ui("图片校验失败，请检查文件。"));
  return blob;
}

export function importButton(box:HTMLElement, client:SupabaseClient) {
  const btn=document.createElement("button");
  btn.textContent=ui("导入并公开「ダリア」3 张");
  const info=document.createElement("div");
  info.setAttribute("role","status");
  box.append(btn,info);
  btn.onclick=async()=>{
    btn.disabled=true;
    try {
      const store=client.storage.from(bucket);
      const {data,error}=await store.list("");
      if(error || !data) throw Error(ui("无法访问存储桶，请先执行 0003 并确认管理员权限。"));
      const {files}=await manifest();
      for(const [i,file] of files.entries()){
        info.textContent=`${ui("上传并核对图片")} `+(i+1)+" / "+files.length;
        if(!data.some(x=>x.name===file.name)){
          const blob=await checked(await (await fetch(root+file.name)).blob(),file.sha);
          const result=await store.upload(file.name,blob,{contentType:"image/webp",upsert:false});
          if(result.error) throw Error(ui("上传失败，可重试。")+file.name);
        }
        const read=await store.download(file.name);
        if(!read.data) throw Error(ui("云端回读失败，请重试。"));
        await checked(read.data,file.sha);
      }
      const result=await client.rpc("publish_mirine_pilot");
      if(result.error || result.data!==3) throw Error(ui("发布未确认，请检查 0003 函数和管理员权限。"));
      location.reload();
    }catch(e){
      info.textContent=e instanceof Error ? e.message : ui("导入失败");
      btn.disabled=false;
    }
  };
}

export async function gallery(client:SupabaseClient) {
  const section=document.createElement("section");
  section.className="pilot";
  document.querySelector(".entry")!.after(section);
  try{
    const {data,error}=await client.from("photos").select("catalog_code,source_url,photo_series!inner(title,release_date,source_url),photo_assets(variant,object_path,sha256)").eq("photo_series.slug","v1-dahlia-20261219").eq("member_id","mirine").order("catalog_code").limit(3);
    if(error) throw error;
    const live=data?.length===3;
    const series=live ? [data[0].photo_series].flat()[0] : null;
    const set:SetInfo=live ? {title:series!.title,date:series!.release_date,url:series!.source_url,
      files:data.flatMap(x=>x.photo_assets.map(a=>({name:a.object_path,variant:a.variant,sha:a.sha256,code:x.catalog_code,source:x.source_url})))} : await manifest();
    section.innerHTML='<small></small><h2></h2><div class="shots"></div><p role="status"></p>';
    section.querySelector("small")!.textContent=(live?ui("云端图鉴"):ui("旧版样图预览 · 尚未导入"))+" · "+set.date;
    section.querySelector("h2")!.textContent="増田三莉音　"+set.title;
    async function url(file:Asset){
      if(!live) return root+file.name;
      const result=await client.storage.from(bucket).download(file.name);
      if(!result.data) throw Error();
      return URL.createObjectURL(await checked(result.data,file.sha));
    }
    const fail=()=>section.querySelector("p")!.textContent=ui("图片读取失败，请刷新后重试。");
    for(const [i,file] of set.files.filter(x=>x.variant==="thumbnail").entries()){
      const card=document.createElement("div");
      card.innerHTML=`<button><img loading="lazy"></button><a target="_blank" rel="noopener noreferrer">${ui("图片来源 ↗")}</a>`;
      const img=card.querySelector("img")!;
      img.alt=set.title+" "+(i+1);
      img.onerror=fail;
      url(file).then(src=>img.src=src).catch(fail);
      const link=card.querySelector("a")!;
      if(file.source?.startsWith("https://")) link.href=file.source;
      card.querySelector("button")!.onclick=async()=>{
        try{
          const src=await url(set.files.find(a=>a.variant==="original"&&a.code===file.code)!);
          const dlg=document.createElement("dialog");
          dlg.innerHTML=`<img><form method="dialog"><button>${ui("关闭")}</button></form>`;
          dlg.querySelector("img")!.src=src;
          dlg.onclose=()=>{if(live) URL.revokeObjectURL(src);dlg.remove()};
          section.append(dlg);
          dlg.showModal();
        }catch{fail()}
      };
      section.querySelector(".shots")!.append(card);
    }
  }catch{section.textContent=ui("图鉴暂时无法加载，请稍后刷新。")}
}
