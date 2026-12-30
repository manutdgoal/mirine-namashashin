import {expect,it} from 'vitest'
import {dimensions,inspect} from '../src/classic/qualityRules'
const photo=(crop_pct:unknown,sha256='a'.repeat(64))=>({catalog_code:'mirine-000-1',member_id:'mirine',
 photo_assets:[{variant:'original',crop_pct,sha256,storage_bucket:'test',object_path:'image',width:600,height:450,byte_size:31234}]})
it('separates distinct frames and normalizes full frame and hash case',()=>{
 const {groups,rows}=inspect([photo(null),photo([0,0,100,100],'A'.repeat(64)),photo([0,0,50,100]),photo([50,0,100,100])])
 expect([...groups.values()]).toEqual([2,1,1])
 expect(rows[0].key).toBe('0-1')
})
it('flags invalid originals without grouping missing hashes',()=>{
 const {groups,rows}=inspect([photo(null,''),photo([50,0,20,100]),photo([-1,0,1,1]),{...photo(null),photo_assets:[]}])
 expect(groups.size).toBe(0)
 expect(rows.every(r=>r.invalid)).toBe(true)
})
it('measures the visible crop and accepts the threshold itself',()=>{
 expect(dimensions([0,0,30,100],600,450)).toMatchObject({w:180,h:450,low:true})
 expect(dimensions(null,240,340)?.low).toBe(false)
})
