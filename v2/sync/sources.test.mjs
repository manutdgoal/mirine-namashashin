import test from 'node:test'
import assert from 'node:assert/strict'
import {people,readNews,shopScan,duplicate} from './sources.mjs'

test('a pre-release announcement can cover two different photo prizes',()=>{
 const title='43rdシングル「君ロス」発売記念スペシャル応募抽選'
 const text=['■2枚応募43rdシングル『君ロス』サイン入り秘蔵生写真<br>直筆のサイン 各メンバーにつき10名様',
  '■2枚応募43rdシングル『君ロス』サイン入り大判ポストカード',
  '■1枚応募43rdシングル『君ロス』秘蔵生写真 各メンバーにつき10名様'].join('\n')
 const news=code=>readNews(JSON.stringify({data:[{code,title,text,date:'2026/11/06'}]}),people).rows
 const rows=news('102387')
 assert.equal(new Set(rows.map(r=>r.key)).size,2)
 assert.equal(rows.length,2)
 assert(rows.every(r=>r.automatic&&r.n===1&&r.date==='2026-12-02'&&r.targets.length===11))
 assert(news('123456').every(r=>!r.automatic))
})

test('a separate NogiColle listing yields N+R and SR, never five individual slots',async()=>{
 const title='乃木コレランダム生写真5枚セット/43rd制服'
 const product='<a href="/product/16487"><p class="new itemName">'+title+'</p></a>'
 const html={
  'category/2':'<option value="999">2026年12月ランダム生写真</option>',
  'category/999':'<a href="/product/99999"><p class="itemName">生写真/試験</p></a>',
  'product/99999':'販売受付期間 2026/12/05',
  'category/430':product+product,
  'product/16487':'販売受付期間 2026/12/27 '+title+' 32名 &times; 計5種 全160種(各メンバーノーマル3種+レア1種+スーパーレア1種)【計4枚セット】'
 }
 const scan=()=>shopScan(async url=>html[new URL(url).pathname.slice(1)],people)
 const result=await scan()
 const special=result.rows.filter(r=>r.source.endsWith('/16487'))
 assert.equal(result.errors,0)
 assert.equal(special.length,2)
 assert.equal(new Set(special.map(r=>r.key)).size,2)
 assert(special.every(r=>r.automatic&&r.n===4&&r.targets.length===11&&r.targets.every(slug=>!duplicate(r,slug))))
 html['product/16487']+='※増田三莉音の販売はございません'
 const uncertain=(await scan()).rows.find(r=>r.source.endsWith('/16487'))
 assert(!uncertain.automatic&&!uncertain.targets.includes('mirine'))
 html['category/430']='unexpected layout'
 assert.equal((await scan()).errors,1)
})
