import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {setTimeout as sleep} from 'node:timers/promises'

const exec = promisify(execFile)
const hour = 3600000
export const channels = ['news','shop','mercari','auction','fleamarket','suruga']
const official = k => k === 'news' || k === 'shop'
export function due(channel, prev, now, backup) {
  if (!backup) {
    if (!prev) return true
    // A delayed scheduled run can arrive just after a successful fallback.
    if (official(channel)) return !!prev.failures || !prev.success || now - prev.success >= 5.5 * hour
    const last = prev.failures ? (prev.primary?.checked ?? prev.checked) : prev.checked
    return !last || now - last >= (prev.failures ? 6 : 23) * hour
  }
  if (prev?.via === 'backup' && now - prev.checked < 5 * hour) return false
  return !!prev?.failures || !prev?.success || now - prev.success >= (official(channel) ? 5.5 : 23) * hour
}

function count(map,key) { map[key]=(map[key]||0)+1 }
export function diagnostics() {
  return {http:{},issues:{},retries:0,attempts:0,missed:[]}
}
function failure(reason) { const e=new Error(reason);e.reason=reason;return e }
const transient = new Set(['network','timeout','short','unmatched','format','HTTP 408','HTTP 500','HTTP 502','HTTP 503','HTTP 504'])

// Keep body, request headers, URLs and stderr out of public diagnostics.
async function request(url) {
  let output, code=0
  try {
    const res=await exec('curl',['-sS','--proto','=https','--max-time','20','--connect-timeout','8',
      '--max-filesize','6000000','-w','\n%{http_code}',url],{maxBuffer:6100000,timeout:24000})
    output=res.stdout
  } catch(e) {
    code=e.killed?28:e.code
    output=e.stdout||''
  }
  const i=output.lastIndexOf('\n')
  return {http:i>=0 && /^\d{3}$/.test(output.slice(i+1)) ? Number(output.slice(i+1)) : 0,
    body:i<0?'':output.slice(0,i),code}
}
export async function read(url,log,parse=body=>body,send=request,wait=sleep) {
  for (let attempt=0;attempt<2;attempt++) {
    if (attempt) { log.retries++; await wait(1200 + Math.floor(Math.random()*600)) }
    log.attempts++
    const {http,body,code}=await send(url)
    if (http) count(log.http,http)
    try {
      if (http && (http<200 || http>=300)) throw failure('HTTP '+http)
      if (code===28) throw failure('timeout')
      if (code===63 || code==='ERR_CHILD_PROCESS_STDIO_MAXBUFFER') throw failure('size')
      if (code===35 || code===60) throw failure('TLS')
      if (code || !http) throw failure('network')
      if (/<title[^>]*>\s*(?:access denied|just a moment|captcha|robot check|attention required)/i.test(body.slice(0,16000))) throw failure('challenge')
      if (body.length<128) throw failure('short')
      const parsed=parse(body)
      if (Array.isArray(parsed) && !parsed.length) throw failure('unmatched')
      return parsed
    } catch(e) {
      const reason=e.reason||'format'
      if (!attempt && transient.has(reason)) continue
      count(log.issues,reason)
      throw failure(reason)
    }
  }
}

export function record(channel,prev,log,status,matches,backup,checked=Date.now()) {
  const failed=Object.keys(log.issues).length>0
  const state={channel,success:failed ? prev?.success||0 : checked,checked,
    failures:failed ? (prev?.failures||0)+1 : 0, matches,status,via:backup?'backup':'v2',...log}
  // Keep the direct failure visible after a successful alternative scan. Never nest histories.
  if (backup && prev) {
    const primary=prev.via==='backup'?prev.primary:prev
    if (primary) {
      const {checked,failures,http,issues,status,retries,missed}=primary
      state.primary={checked,failures,http,issues,status,retries,missed}
    }
  }
  return state
}

export function report(s) {
  const pairs=m=>Object.entries(m||{}).map(([k,v])=>k+'×'+v).join(', ') || '—'
  const msg=s.channel+' '+s.status+' | HTTP '+pairs(s.http)+' | 重试 '+s.retries+
    ' | 问题 '+pairs(s.issues)+' | 匹配 '+s.matches+' | 未读 '+(s.missed.join(', ')||'—')
  console.log(msg)
  if (s.failures && process.env.GITHUB_ACTIONS==='true')
    console.log('::warning title=V2 '+s.channel+'::'+msg+'。保留上次成功时间，等待备用复查。')
  return msg
}
