import type {SupabaseClient} from "@supabase/supabase-js";
export type Mark="favorites"|"owned_photos";
export class Collection {
  favorites=new Set<string>();
  owned_photos=new Set<string>();
  // Preserve free-form notes. Only this exact versioned format belongs to the counter.
  private notes=new Map<string,string|null>();
  quantity(id:string){
    if(!this.owned_photos.has(id))return 0;
    const match=/^mirine:v2:copies:([2-9]|[1-9]\d{1,2})$/.exec(this.notes.get(id)??"");
    return match?Number(match[1]):1;
  }
  async setQuantity(id:string,previous:number,next:number){
    if(!this.ready||!Number.isInteger(next)||next<1||next>999||previous!==this.quantity(id))throw Error("stale");
    const old=this.notes.get(id)??null;
    if(old!==null&&previous===1)throw Error("existing-note");
    const note=next===1?null:"mirine:v2:copies:"+next;
    const query=this.db.from("owned_photos").update({note}).eq("user_id",this.user).eq("photo_id",id);
    const {data,error}=await (old===null?query.is("note",null):query.eq("note",old)).select("photo_id");
    if(error||data?.length!==1)throw Error("stale");
    this.notes.set(id,note);
  }
  pending=new Set<string>();
  ready=false;
  constructor(private db:SupabaseClient,readonly user:string){}
  async read(){
    if(!this.user)return;
    await Promise.all((["favorites","owned_photos"] as const).map(async table=>{
      for(let offset=0;;offset+=500){
        const fields=table==="owned_photos"?"photo_id,note":"photo_id";
        const {data,error}=await this.db.from(table).select(fields).eq("user_id",this.user).order("photo_id").range(offset,offset+499).returns<{photo_id:string,note?:string|null}[]>();
        if(error)throw error;
        data.forEach(row=>{this[table].add(row.photo_id);if(table==="owned_photos")this.notes.set(row.photo_id,row.note??null)});
        if(data.length<500)break;
      }
    }));
    this.ready=true;
  }
  async change(table:Mark,ids:string[],add:boolean){
    if(!this.ready||this.pending.has(table))return;
    this.pending.add(table);
    try{
      const query=this.db.from(table);
      const {error,data}=await (add?
        query.upsert(ids.map(photo_id=>({photo_id,user_id:this.user})),{onConflict:"user_id,photo_id",ignoreDuplicates:true}):
        query.delete().eq("user_id",this.user).in("photo_id",ids)).select("photo_id");
      if(error||!data)throw error??new Error();
      for(const id of ids)if(add)this[table].add(id);else {this[table].delete(id);if(table==="owned_photos")this.notes.delete(id)}
    }finally{this.pending.delete(table)}
  }
}
