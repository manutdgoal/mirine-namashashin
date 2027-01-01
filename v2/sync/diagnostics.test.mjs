import test from 'node:test'
import assert from 'node:assert/strict'
import {due,read,record,diagnostics} from './diagnostics.mjs'
const now=Date.now(),hour=3600000
const stub=(http=200,code=0,body='.'.repeat(512))=>async()=>({http,body,code})
const wait=async()=>{}
test('timeout then 200 is a recovery, with a retry count',async()=>{
 const log=diagnostics()
 const send=()=>log.attempts===1?stub(0,28)():stub()()
 await read('',log,undefined,send,wait)
 assert.equal(log.retries,1)
 assert.equal(log.http[200],1)
 assert.deepEqual(log.issues,{})
})
test('HTTP failure, connection, empty parse, short page and challenge are distinct',async()=>{
 for(const [reason,send,parse,retries] of [
  ['HTTP 403',stub(403),undefined,0],['HTTP 429',stub(429),undefined,0],
  ['HTTP 503',stub(503),undefined,1],['timeout',stub(0,28),undefined,1],
  ['network',stub(0,7),undefined,1],['short',stub(200,0,'hi'),undefined,1],
  ['challenge',stub(200,0,'<title>Access Denied</title>'),undefined,0],
  ['unmatched',stub(),()=>[],1],['format',stub(),()=>JSON.parse('!'),1]]){
   const d=diagnostics()
   await assert.rejects(read('',d,parse,send,wait),{reason})
   assert.deepEqual(d.issues,{[reason]:1})
   assert.equal(d.retries,retries)
 }
})
test('backup targets only failed or stale sources and preserves direct diagnostics',()=>{
 const healthy={via:'v2',success:now-hour,checked:now-hour,failures:0}
 for(const channel of ['news','shop','mercari','suruga','auction','fleamarket'])assert(!due(channel,healthy,now,true))
 assert(!due("news",healthy,now+4*hour,true))
 assert(due("news",healthy,now+4.5*hour,true))
 assert(!due("mercari",healthy,now+21*hour,true))
 assert(due("mercari",healthy,now+22*hour,true))
 assert(due('news',healthy,now+11*hour,true))
 assert(due('auction',healthy,now+29*hour,true))
 const log=diagnostics()
 log.issues.unmatched=1
 const bad=record('mercari',healthy,log,'partial',10,false,now)
 assert.equal(bad.success,healthy.success)
 assert(due('mercari',bad,now,true))
 const again=record('mercari',bad,log,'partial',10,true,now+hour)
 assert(!due('mercari',again,now+2*hour,true))
 assert(due('mercari',again,now+6*hour,false))
 const fixed=record('mercari',again,diagnostics(),'ok',12,true,now+7*hour)
 assert.equal(fixed.primary.checked,now)
 assert.equal(fixed.primary.issues.unmatched,1)
 assert.equal(fixed.failures,0)
 assert(!due('mercari',fixed,now+9*hour,false))
 assert(due('mercari',fixed,now+30*hour,false))
})
test('a late primary run respects a recent recovery and retries failures',()=>{
 const fresh={via:'backup',success:now,checked:now,failures:0}
 for(const channel of ['news','shop']){
  assert(!due(channel,fresh,now+hour,false))
  assert(due(channel,fresh,now+5.5*hour,false))
  assert(due(channel,{...fresh,failures:1},now+hour,false))
 }
})
