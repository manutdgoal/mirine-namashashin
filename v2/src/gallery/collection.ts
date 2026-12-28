import type {SupabaseClient} from "@supabase/supabase-js";
export type Mark="favorites"|"owned_photos";
export class Collection {
  favorites=new Set<string>();
  owned_photos=new Set<string>();
  pending=new Set<string>();
  ready=false;
  constructor(private db:SupabaseClient,readonly user:string){}
  async read(){
    if(!this.user)return;
    await Promise.all((["favorites","owned_photos"] as const).map(async table=>{
      for(let offset=0;;offset+=500){
        const {data,error}=await this.db.from(table).select("photo_id").eq("user_id",this.user).order("photo_id").range(offset,offset+499);
        if(error)throw error;
        data.forEach(row=>this[table].add(row.photo_id));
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
      for(const id of ids)if(add)this[table].add(id);else this[table].delete(id);
    }finally{this.pending.delete(table)}
  }
}
