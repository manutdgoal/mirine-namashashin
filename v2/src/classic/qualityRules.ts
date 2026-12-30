type Asset={variant:string,sha256:string|null,object_path:string,storage_bucket:string,crop_pct:unknown,width:number|null,height:number|null,byte_size:number|null}
export type Photo={catalog_code:string,member_id:string,photo_assets:Asset[]}
export function dimensions(frame:unknown,width:number,height:number){
 const a=frame??[0,0,100,100]
 if(!Array.isArray(a)||a.length!==4||!a.every(x=>Number.isFinite(x)&&x>=0&&x<=100))return null
 const [x,y,right,bottom]=a
 if(right<=x||bottom<=y)return null
 const w=Math.round(width*(right-x)/100),h=Math.round(height*(bottom-y)/100)
 return {frame:a,w,h,low:Math.min(w,h)<240}
}
export function inspect(photos:Photo[]){
 const groups=new Map<string,number>()
 const rows=photos.map(p=>{
  const a=p.photo_assets.find(x=>x.variant==='original')
  const code=/^(?:mirine|v1)-(\d+)-(\d+)$/.exec(p.catalog_code)
  const key=code?Number(code[1])+'-'+Number(code[2]):''
  const d=a&&dimensions(a.crop_pct,a.width||0,a.height||0)
  const hash=a?.sha256?.toLowerCase()||''
  const group=d&&/^[a-f0-9]{64}$/.test(hash)?hash+':'+d.frame.join(','):''
  if(group)groups.set(group,(groups.get(group)||0)+1)
  const invalid=!group||!key||!a?.object_path||!a.storage_bucket||a.byte_size===0
  return {p,a,key,d,group,invalid,failed:false,checked:false}
 })
 return {rows,groups}
}
