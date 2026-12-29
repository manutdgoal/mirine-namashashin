// Public static files only. Never replay a mutation or authentication request.
export async function readStatic<T>(path:string,decode:(response:Response)=>Promise<T>,immutable=false):Promise<T>{
 for(let attempt=0;;attempt++){
  let permanent=false
  try{
   const response=await fetch(path,{signal:AbortSignal.timeout?.(18000),cache:attempt?'reload':immutable?'force-cache':'default'})
   if(!response.ok){
    permanent=response.status>=400&&response.status<500&&response.status!==408
    throw Error('HTTP '+response.status)
   }
   return await decode(response)
  }catch(error){
   if(attempt||permanent||navigator.onLine===false)throw error
   await new Promise(resolve=>setTimeout(resolve,450))
  }
 }
}
