export function shuffledRound<T>(items:readonly T[],previous?:readonly T[],random=Math.random){
 const order=[...(previous??items)]
 // Keep the previous pair away from the first draw whenever possible.
 for(let i=0;i<order.length-1;i++){
  const end=previous&&i<2&&order.length>=4?order.length-2:order.length
  const j=i+Math.floor(random()*(end-i))
  ;[order[i],order[j]]=[order[j],order[i]]
 }
 return {order,page:0}
}

export function unpackThumbnails(pack:Blob,entries:[string,number][]){
 let offset=0
 const images=entries.map(([key,size])=>{
  if(!Number.isSafeInteger(size)||size<=0||offset+size>pack.size)throw Error('thumbnail size')
  const image=pack.slice(offset,offset+size,'image/webp')
  offset+=size
  return [key,image] as const
 })
 if(offset!==pack.size)throw Error('thumbnail size')
 return images
}

export const normalize=(s:string)=>s.normalize('NFKC').toLowerCase().replaceAll('增','増').replace(/[「」・\s.\-\/年月]/g,'')
export function searchIndex<T extends object>(describe:(item:T)=>string){
 const cache=new WeakMap<T,string>()
 return (query:string)=>{
  const terms=query.split(/\s+/).map(normalize).filter(Boolean)
  return (item:T)=>{
   if(!terms.length)return true
   if(!cache.has(item))cache.set(item,normalize(describe(item)))
   const text=cache.get(item)!
   return terms.every(term=>text.includes(term))
  }
 }
}
