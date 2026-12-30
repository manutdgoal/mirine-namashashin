import {it,expect} from 'vitest'
import {backupState,taskState,sourceState} from '../src/auth/health'
const now=Date.UTC(2026,11,30)
const ago=(hours:number)=>new Date(now-hours*3600000).toISOString()
const row={task:'db',last_success:ago(20),expires_at:ago(-20),reported_at:ago(1),failed_at:null}
it('distinguishes stale reports from failures and expired artifacts',()=>{
 expect(backupState(row,now)).toBe('ok')
 expect(backupState({...row,failed_at:ago(2)},now)).toBe('fail')
 expect(backupState({...row,failed_at:ago(22)},now)).toBe('ok')
 expect(backupState({...row,reported_at:ago(13)},now)).toBe('reportLate')
 expect(backupState({...row,expires_at:ago(1)},now)).toBe('expired')
 expect(backupState({...row,last_success:ago(37)},now)).toBe('late')
 expect(backupState({...row,task:'images',last_success:ago(168)},now)).toBe('ok')
})
it('keeps partial source failures visible even after successful runs',()=>{
 const run={status:'completed',conclusion:'success',run_number:9,updated_at:ago(1)}
 expect(taskState(run,now)).toBe('ok')
 expect(taskState({...run,updated_at:ago(15)},now)).toBe('late')
 expect(taskState({...run,conclusion:'failure'},now)).toBe('fail')
 expect(sourceState({channel:'news',success:now,failures:1},12,now)).toBe('fail')
 expect(sourceState(undefined,36,now)).toBe('unknown')
})
