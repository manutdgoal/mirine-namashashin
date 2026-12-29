import {digest} from '../gallery/archive'

// Only verified public originals. No tokens, drafts, profiles or personal photos.
const MB=1024*1024
const maxDisk=48*MB
const maxMemory=12*MB
const expiry=30*86400000
let database:Promise<IDBDatabase>|undefined
function open(){
 return database??=new Promise<IDBDatabase>((resolve,reject)=>{
  const r=indexedDB.open('mirine.v2.published',1)
  r.onupgradeneeded=()=>{
   r.result.createObjectStore('files')
   r.result.createObjectStore('info').createIndex('date','date')
  }
  r.onsuccess=()=>resolve(r.result)
  r.onerror=r.onblocked=()=>reject(Error('no local cache'))
 })
}
function get<T>(r:IDBRequest<T>){
 return new Promise<T>((resolve,reject)=>{
  r.onsuccess=()=>resolve(r.result)
  r.onerror=()=>reject(r.error)
 })
}
async function read(hash:string){
 const db=await open()
 const tx=db.transaction(['files','info'])
 const [meta,file]=await Promise.all([get(tx.objectStore('info').get(hash)),get(tx.objectStore('files').get(hash))])
 if(meta?.date>Date.now()-expiry&&file instanceof Blob&&await digest(file)===hash)return file
}
async function write(hash:string,file:Blob){
 const db=await open()
 const tx=db.transaction(['files','info'],'readwrite')
 const files=tx.objectStore('files'),info=tx.objectStore('info')
 files.put(file,hash);info.put({date:Date.now(),size:file.size},hash)
 let count=0,total=0
 const scan=info.index('date').openCursor(null,'prev')
 scan.onsuccess=()=>{
  const c=scan.result
  if(!c)return
  total+=c.value.size
  if(++count>320||total>maxDisk||c.value.date<Date.now()-expiry){
   files.delete(c.primaryKey);c.delete()
  }
  c.continue()
 }
}
export class Pictures{
 private memory=new Map<string,Blob>()
 private pending=new Map<string,Promise<Blob>>()
 private size=0
 private active=0
 private queue:Array<()=>void>=[]
 private async load(hash:string,download:()=>Promise<Blob>,needed:()=>boolean){
  if(this.active>=3)await new Promise<void>(resolve=>this.queue.push(resolve))
  else this.active++
  try{
   if(!needed())throw Error('inactive')
   let file=await read(hash).catch(()=>undefined)
   if(!file){
    if(!needed())throw Error('inactive')
    file=await download()
    if(await digest(file)!==hash)throw Error('invalid image')
    void write(hash,file).catch(()=>{})
   }
   this.memory.set(hash,file);this.size+=file.size
   while(this.size>maxMemory||this.memory.size>48){
    const oldest=this.memory.keys().next().value!
    this.size-=this.memory.get(oldest)!.size
    this.memory.delete(oldest)
   }
   return file
  }finally{
   const next=this.queue.shift()
   if(next)next();else this.active--
  }
 }
 request(hash:string,download:()=>Promise<Blob>,needed:()=>boolean):Promise<Blob>{
  const hit=this.memory.get(hash)
  if(hit){this.memory.delete(hash);this.memory.set(hash,hit);return Promise.resolve(hit)}
  const waiting=this.pending.get(hash)
  if(waiting)return waiting.catch(e=>{
   if(e.message==='inactive'&&needed())return this.request(hash,download,needed)
   throw e
  }) as Promise<Blob>
  const task=this.load(hash,download,needed).finally(()=>this.pending.delete(hash))
  this.pending.set(hash,task)
  return task
 }
}
