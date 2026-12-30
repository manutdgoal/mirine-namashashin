import {ui} from '../lib/ui'
import type {SupabaseClient} from '@supabase/supabase-js'
const hour=3600000
const repo='manutdgoal/mirine-namashashin'
const backup='https://github.com/manutdgoal/mirine-archive-backup/actions/workflows/'
type Status='ok'|'late'|'fail'|'unknown'|'active'|'setup'|'waiting'|'expired'|'reportLate'
type Item={name:string,status:Status,time?:number,link?:string}
type Report={task:string,last_success:string|null,expires_at:string|null,failed_at:string|null,reported_at:string}
type Feed={channel:string,success:number,failures:number}
type Run={status:string,conclusion:string|null,updated_at:string,run_number:number}
function stamp(value?:string|null){return value?Date.parse(value):NaN}
export function freshness(time:number,limit:number,now:number):Status{
 if(!Number.isFinite(time)||time<=0||time>now+5*60000)return 'unknown'
 return now-time>limit*hour?'late':'ok'
}
export function backupState(row:Report,now:number):Status{
 const last=stamp(row.last_success),fail=stamp(row.failed_at)
 if(fail>0&&(!last||fail>last))return 'fail'
 if(stamp(row.expires_at)<=now)return 'expired'
 if(freshness(stamp(row.reported_at),12,now)!=='ok')return 'reportLate'
 if(!last)return 'waiting'
 if(!stamp(row.expires_at))return 'unknown'
 return freshness(last,row.task==='images'?192:36,now)
}
export function taskState(run:Run,now:number):Status{
 const age=freshness(stamp(run.updated_at),12,now)
 if(run.status!=='completed')return age==='ok'?'active':age
 return run.conclusion==='success'?age:'fail'
}
export function sourceState(row:Feed|undefined,limit:number,now:number):Status{
 if(!row||!Number.isInteger(row.failures)||row.failures<0)return 'unknown'
 return row.failures?'fail':freshness(row.success,limit,now)
}
async function json(url:string){
 const res=await fetch(url,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)})
 if(!res.ok)throw Error()
 return res.json()
}
async function task(file:string,name:string,now:number):Promise<Item>{
 const path=repo+'/actions/workflows/'+file
 const link='https://github.com/'+path
 try{
  const run=(await json('https://api.github.com/repos/'+path+'/runs?branch=main&per_page=1')).workflow_runs[0]
  return {name,link,status:taskState(run,now),time:stamp(run.updated_at)}
 }catch{return {name,link,status:'unknown'}}
}
async function sources(now:number):Promise<Item[]>{
 let rows:Feed[]=[]
 try{
  const data=await json('./feed/latest.json')
  if(Array.isArray(data.status))rows=data.status
 }catch{/* Report unknown for each missing source. */}
 return [['news',ui('官网公告')],['shop',ui('官方商店')],['mercari','メルカリ'],['suruga',ui('骏河屋')],['auction',ui('Yahoo! 拍卖')],['fleamarket','Yahoo! フリマ']].map(([channel,name],i)=>{
  const row=rows.find(x=>x?.channel===channel)
  return {name,status:sourceState(row,i<2?12:36,now),time:row?.success}
 })
}
async function reports(client:SupabaseClient,now:number):Promise<Item[]>{
 let rows:Report[]=[],fallback:Status='unknown'
 try{
  const {data,error}=await client.from('mirine_backup_health').select('task,last_success,expires_at,failed_at,reported_at').abortSignal(AbortSignal.timeout(8000))
  if(error?.code==='PGRST205'||error?.code==='42P01')fallback='setup'
  else if(!error&&Array.isArray(data)){rows=data;fallback='waiting'}
 }catch{/* unavailable */}
 return ['db','images'].map((key,i)=>{
  const row=rows.find(x=>x.task===key)
  const status=row?backupState(row,now):fallback
  return {name:i?ui('图片备份'):ui('数据库备份'),status,time:stamp(row?.last_success),
   link:backup+(['reportLate','waiting','setup'].includes(status)?'report.yml':'backup.yml')}
 })
}
function add<K extends keyof HTMLElementTagNameMap>(box:HTMLElement,tag:K,text:string){
 const el=document.createElement(tag);el.textContent=text;box.append(el);return el
}
export async function monitor(box:HTMLElement,client:SupabaseClient){
 const now=Date.now()
 const labels:Record<Status,string>={ok:ui('正常'),late:ui('更新超时'),fail:ui('存在失败'),unknown:ui('无法核实'),active:ui('运行中'),setup:ui('需升级 0009'),waiting:ui('暂无备份记录'),expired:ui('备份已过期'),reportLate:ui('状态回传超时')}
 const fold=add(box,'details','');fold.className='monitor'
 const head=add(fold,'summary',ui('运行监控')+' · '+ui('读取中…'))
 const items=(await Promise.all([task('mirine-v2.yml',ui('自动查新'),now),task('mirine-health.yml',ui('站点巡检'),now),reports(client,now),sources(now)])).flat()
 if(!fold.isConnected)return
 const warn=(x:Item)=>!['ok','active'].includes(x.status)
 const alerts=items.filter(warn)
 head.textContent=ui('运行监控')+' · '+(alerts.length?ui('需关注')+' '+alerts.length:ui('无异常提醒'))
 if(alerts.length)head.className='attention'
 add(fold,'small',ui('任务显示最近运行时间，数据源和备份显示最近成功时间。'))
 for(const item of items.sort((a,b)=>Number(warn(b))-Number(warn(a)))){
  const row=add(fold,'article','')
  if(item.link){
   const a=add(row,'a',item.name+' ↗');a.href=item.link;a.target='_blank';a.rel='noopener noreferrer'
  }else add(row,'span',item.name)
  add(row,'b',labels[item.status]).className=warn(item)?'attention':''
  if(item.time&&Number.isFinite(item.time))add(row,'small',new Date(item.time).toLocaleString(document.documentElement.lang,{dateStyle:'medium',timeStyle:'short'}))
 }
 add(fold,'small',ui('告警阈值：巡检、查新、官方源与状态回传 12 小时，市场与数据库 36 小时，图片 8 天。'))
}
