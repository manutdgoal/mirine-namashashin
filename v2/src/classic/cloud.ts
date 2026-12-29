import type {SupabaseClient} from "@supabase/supabase-js";
import {Collection,type Mark} from "../gallery/collection";
import {Pictures} from "./pictures";

type Item={i:number,shots:{pic?:string}[],img?:string,cover?:string};
type Asset={object_path:string,storage_bucket:string,sha256:string};
type Entry={id:string,asset:Asset};
export class Cloud{
 marks:Collection;
 slots=new Map<string,Entry>();
 loaded=new Map<string,Promise<void>>();
 private pictures=new Pictures();
 constructor(private db:SupabaseClient,readonly uid:string){
   this.marks=new Collection(db,uid);
 }
 async read(){
   if(!this.uid)return;
   await this.marks.read();
   const ids=[...new Set([...this.marks.favorites,...this.marks.owned_photos])];
   for(let i=0;i<ids.length;i+=80){
     const {data,error}=await this.db.from("photos").select("id,catalog_code").in("id",ids.slice(i,i+80));
     if(error)throw error;
     for(const p of data)this.bind(p.catalog_code,p.id);
   }
 }
 byKey=new Map<string,string>();
 bind(code:string,id:string){
   const match=/^(?:mirine|v1)-(\d+)-(\d+)$/.exec(code);
   if(!match)return "";
   const key=Number(match[1])+"-"+match[2];
   this.byKey.set(key,id);return key;
 }
 ensure(member:string){
   const old=this.loaded.get(member);
   if(old)return old;
   const task=this.load(member).catch(e=>{this.loaded.delete(member);throw e});
   this.loaded.set(member,task);
   return task;
 }
 private async load(member:string){
   const {data,error}=await this.db.from("photos").select("id,catalog_code,photo_assets(storage_bucket,object_path,sha256,variant)").eq("member_id",member);
   if(error)throw error;
   for(const p of data){
     const key=this.bind(p.catalog_code,p.id);
     const asset=p.photo_assets.find(x=>x.variant==="original");
     if(asset&&key)this.slots.set(key,{id:p.id,asset});
   }
 }
 async photo(item:Item,member:string,j:number,needed:()=>boolean){
   await this.ensure(member)
   const a=this.slots.get(item.i+"-"+j)?.asset
   if(!a||!a.sha256)throw Error("unknown slot")
   return this.pictures.request(a.sha256,async()=>{
     const result=await this.db.storage.from(a.storage_bucket).download(a.object_path,{}, {signal:AbortSignal.timeout(20000)})
     if(!result.data)throw Error("asset unavailable")
     return result.data
   },needed)
 }
 async change(member:string,keys:string[],table:Mark,add:boolean){
   await this.ensure(member);
   const ids=keys.map(k=>this.byKey.get(k)).filter((x):x is string=>!!x);
   if(ids.length)await this.marks.change(table,ids,add);
 }
}
