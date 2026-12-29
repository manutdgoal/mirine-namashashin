import {expect,it,vi} from 'vitest'
import {searchIndex,shuffledRound,unpackThumbnails} from '../src/classic/catalogTools'

it('keeps all notes and avoids repeating the previous pair',()=>{
 const items=[1,2,3,4,5,6]
 for(const value of [0,.25,.5,.999]){
  const {order}=shuffledRound(items,items,()=>value)
  expect([...order].sort()).toEqual(items)
  expect(order.slice(0,2).every(n=>n<5)).toBe(true)
 }
})
it('reads each image boundary in manifest order',async()=>{
 const images=unpackThumbnails(new Blob(['abc']),[['a',1],['b',2]])
 expect(await images[1][1].text()).toBe('bc')
})
it.each([0,-1,1,2.5,4])('rejects invalid manifest size %s',size=>{
 expect(()=>unpackThumbnails(new Blob(['abc']),[['a',size]])).toThrow()
})
it('skips empty searches and indexes each item only once across queries',()=>{
 const describe=vi.fn(()=> '増田三莉音 ダリア 2026-12')
 const find=searchIndex(describe),item={}
 expect(find('')(item)).toBe(true)
 expect(describe).not.toHaveBeenCalled()
 expect(find('增田 ２０２６年１２月')(item)).toBe(true)
 expect(find('ダリア 2025')(item)).toBe(false)
 expect(describe).toHaveBeenCalledTimes(1)
})
