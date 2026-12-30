"""Public production smoke test in fresh Chrome contexts. No sign-ins or uploads."""
from playwright.sync_api import sync_playwright,expect
import os,time
base='https://manutdgoal.github.io/mirine-namashashin/v2/'
def elapsed(t):return round(time.monotonic()-t,2)
def run(browser,w,h):
 ctx=browser.new_context(viewport=dict(width=w,height=h),is_mobile=w<600,has_touch=w<600)
 p=ctx.new_page()
 errors=[]
 def response(r):
  if r.status>=400 and ('supabase.co' in r.url or r.url.startswith(base)):
   print('HTTP',r.status,r.url.split('?')[0].split('/')[-1][:45],flush=True)
 p.on('response',response)
 p.on('pageerror',lambda e:errors.append(type(e).__name__))
 p.set_default_timeout(20000)
 L=p.locator
 try:
  t=time.monotonic()
  p.goto(base+'?lang=zh-CN',wait_until='domcontentloaded')
  expect(L('.members a.book')).to_have_count(11,timeout=20000)
  print(w,'11 member books ready',elapsed(t),flush=True)
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
  for i in (range(11) if w<600 else [0,1]):
   L('.members a.book').nth(i).click()
   L('#gallery .card').first.wait_for()
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),i
   print(w,'member',i,'cards',L('#gallery .card').count(),flush=True)
   L('#home').click()
   L('.members a.book').first.wait_for()
  L('.members a.book').first.click()
  L('[data-size="3"]').click()
  L('#month').select_option('2026-12')
  L('#q').fill('ダリア')
  card=L('#gallery [data-open="0"]')
  card.wait_for()
  assert not L('#review').is_visible()
  t=time.monotonic()
  card.click()
  expect(L('#detail [data-img] img[src^="blob:"]')).to_have_count(3,timeout=25000)
  print(w,'three original images ready',elapsed(t),flush=True)
  L('#detail [data-img="0"]').click()
  expect(L('#large .picnav')).to_contain_text('1 / 3')
  assert '小知识' not in L('#large').inner_text()
  L('#large [data-dir="1"]').click()
  expect(L('#large .picnav')).to_contain_text('2 / 3')
  L('#large [data-dir="-1"]').click()
  expect(L('#large .picnav')).to_contain_text('1 / 3')
  p.keyboard.press('Escape')
  p.keyboard.press('Escape')
  for lang in ['ja','zh-TW','zh-CN']:
   L('.langChoice:visible').first.select_option(lang)
   L('#account').first.click()
   L('#cloudProfile input[type=email]').wait_for()
   assert not L('#cloudProfile .role').count()
   if L("#cloudProfile [data-mode=signup]").count():L("#cloudProfile [data-mode=signup]").click()
   expect(L("#cloudProfile h2")).to_have_text({"ja":"新規登録","zh-TW":"註冊帳號","zh-CN":"注册账号"}[lang])
   print(w,lang,'signup',L('#cloudProfile h2').inner_text(),flush=True)
   p.keyboard.press('Escape')
  p.goto(base+'?view=compact&lang=zh-CN',wait_until='domcontentloaded')
  L('#albums .shots').first.wait_for()
  L('#albums .view canvas').first.wait_for()
  print(w,'compact gallery loaded',flush=True)
  assert not errors,errors
  print('PASS live guest',w,flush=True)
 finally:ctx.close()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'])
 failed=[]
 for w,h in [(390,844),(1440,900)]:
  try:run(b,w,h)
  except Exception as e:
   import traceback
   print(w,traceback.extract_tb(e.__traceback__)[1],str(e)[:400],flush=True)
   failed.append(w)
 b.close()
 if failed:raise SystemExit('Failed browser widths '+str(failed))
