import {afterEach,expect,it,vi} from 'vitest'
import {initializeLanguage,ui} from '../src/lib/ui'

afterEach(()=>vi.unstubAllGlobals())
it('updates common controls without reloading the module',()=>{
 const page={lang:'zh-CN'}
 vi.stubGlobal('document',{documentElement:page})
 for(const [lang,account,list,role] of [
  ['ja','マイアカウント','交換リスト','管理者'],
  ['zh-TW','我的帳號','交換清單','管理員'],
  ['zh-CN','我的账号','交换清单','管理员']
 ]){
  page.lang=lang
  expect([ui('我的账号'),ui('交换清单'),ui('管理员')]).toEqual([account,list,role])
 }
})
it('uses a shared link language before the saved language and remembers it',()=>{
 const page={lang:''}
 let stored='zh-TW'
 const address={href:'https://example.org/?lang=ja'}
 vi.stubGlobal('document',{documentElement:page})
 vi.stubGlobal('location',address)
 vi.stubGlobal('localStorage',{getItem:()=>stored,setItem:(_:string,v:string)=>{stored=v}})
 expect(initializeLanguage()).toBe('ja')
 address.href='https://example.org/'
 expect(initializeLanguage()).toBe('ja')
 expect(ui('密码')).toBe('パスワード')
})
