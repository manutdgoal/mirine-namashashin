"""Mobile fault injection against the local build, with no production API traffic."""
import gzip,json,os
from playwright.sync_api import sync_playwright,expect
base='http://127.0.0.1:4180/mirine-namashashin/v2/'
catalog=json.load(gzip.open('dist/archive/catalog.bin'))
packs=catalog['members'][0]['thumbnails']
first,last=packs[0]['file'],packs[-1]['file']
attempts={first:0,last:0,'catalog.bin':0}
pending=[]
def route(r):
    u=r.request.url
    name=u.split('/')[-1]
    if not u.startswith(base):return r.fulfill(json=[])
    if name in attempts:
        attempts[name]+=1
        if name=='catalog.bin' and attempts[name]==1:return r.fulfill(status=503)
        if name==last:
            if attempts[name]==1:
                pending.append(r)
                return
            if attempts[name]==2:return r.fulfill(status=503)
    r.continue_()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    t=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,service_workers='block')
    t.route('**/*',route)
    errors=[]
    t.on('pageerror',lambda e:errors.append(str(e)))
    t.goto(base+'?member=mirine&lang=ja',wait_until='domcontentloaded')
    t.wait_for_function("document.querySelector('#gallery [data-open=\"0\"] img')?.naturalWidth>0",timeout=16000)
    assert pending and attempts['catalog.bin']==2
    assert t.locator('#gallery [data-tn]').count()>0
    pending.pop().fulfill(status=503)
    expect(t.locator('#packRetry')).to_be_visible(timeout=10000)
    expect(t.locator('#gallery [data-open="0"] img').first).to_be_visible()
    t.locator('#packRetry').click()
    expect(t.locator('#gallery')).to_have_attribute('aria-busy','false',timeout=10000)
    assert attempts[first]==1 and attempts[last]==3
    assert not t.locator('#gallery [data-tn]').count()
    assert not errors,errors
    print('PASS catalog retry, partial render, retained photos, retry missing pack only')
    browser.close()
