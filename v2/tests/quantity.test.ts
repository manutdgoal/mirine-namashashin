import {expect,it} from 'vitest'
import {Collection} from '../src/gallery/collection'
import type {SupabaseClient} from '@supabase/supabase-js'

async function setup(note:string|null=null){
 const row={photo_id:'p',user_id:'u',note}
 const db={from(table:string){
  const filters:Record<string,string|null>={}
  let patch: {note:string|null}|undefined
  return {
   update(data:{note:string|null}){patch=data;return this},
   eq(k:string,v:string){filters[k]=v;return this},
   is(k:string,v:null){filters[k]=v;return this},
   order(){return this}, range(){return this},
   returns(){return {data:table==='owned_photos'?[{...row}]:[]}},
   select(){
    if(!patch)return this
    if(filters.user_id!==row.user_id||filters.photo_id!==row.photo_id||filters.note!==row.note)return {data:[]}
    row.note=patch.note
    return {data:[row]}
   }
  }
 }}
 const marks=new Collection(db as unknown as SupabaseClient,'u')
 await marks.read()
 return {marks,row}
}
it('counts distinct poses separately from copies',async()=>{
 const {marks,row}=await setup()
 expect(marks.quantity('missing')).toBe(0)
 expect(marks.quantity('p')).toBe(1)
 await marks.setQuantity('p',1,2)
 await marks.read()
 expect(marks.quantity('p')).toBe(2)
 expect(marks.owned_photos.size).toBe(1)
 await marks.setQuantity('p',2,1)
 expect(row.note).toBeNull()
})
it('preserves existing notes',async()=>{
 const {marks,row}=await setup('favorite')
 await expect(marks.setQuantity('p',1,2)).rejects.toThrow('existing-note')
 expect(row.note).toBe('favorite')
})
it('rejects stale changes from another device',async()=>{
 const {marks,row}=await setup()
 row.note='mirine:v2:copies:3'
 await expect(marks.setQuantity('p',1,2)).rejects.toThrow('stale')
 expect(row.note).toBe('mirine:v2:copies:3')
})
it.each([0,1.5,1000])('rejects invalid quantity %s',async n=>{
 const {marks}=await setup()
 await expect(marks.setQuantity('p',1,n)).rejects.toThrow()
})
