"""Read-only V2 checks. Only a publishable key may be used."""
from concurrent.futures import ThreadPoolExecutor
import gzip,json,os,re,time
from urllib.request import Request,urlopen
from urllib.error import HTTPError
from pathlib import Path

site="https://manutdgoal.github.io/mirine-namashashin/v2/"
api="https://nntwbkawrtvpvtryfmvj.supabase.co/"
def get(url):
    headers={'apikey':key} if url.startswith(api) else {}
    for attempt in range(2):
        try:
            with urlopen(Request(url,headers=headers),timeout=18) as r:
                return r.read()
        except HTTPError as e:
            if e.code<500 or attempt:raise
        except OSError:
            if attempt:raise
        time.sleep(1)
def feed_health(data,now_ms):
    channels={'news','shop','mercari','suruga','auction','fleamarket'}
    states={s['channel']:s for s in data['status']}
    if not isinstance(data['releases'],list) or not channels.issubset(states):
        return False
    healthy=True
    for channel in sorted(channels):
        state=states[channel]
        limit=12 if channel in ('news','shop') else 36
        age=now_ms-state.get('success',0)
        failures=state.get('failures',0)
        if failures or not (0<=age<=limit*3600000):
            persistent=failures>=2 or not (0<=age<=limit*3600000)
            level='error' if persistent else 'warning'
            print(f'::{level} title=V2 {channel}::failures={int(failures)}, last complete scan {round(age/3600000,1)}h ago')
            if persistent:
                healthy=False
    return healthy

def check(name):
    try:
        if name=='pages':
            entry=re.search(r'src="(/mirine-namashashin/v2/assets/index-[\w-]+\.js)"',get(site).decode())
            ok=entry and len(get(site+'assets/'+entry[1].split('/')[-1]))>500
        elif name=='catalog':
            data=json.loads(gzip.decompress(get(site+'archive/catalog.bin')))
            ok=len(data['members'])>=11 and len(data['series'])>=1674
        elif name=='feed':
            data=json.loads(get(site+'feed/latest.json'))
            ok=feed_health(data,time.time()*1000)
        elif name=='auth':
            data=json.loads(get(api+'auth/v1/settings'))
            ok=data.get('disable_signup') is False and data.get('mailer_autoconfirm') is False and data['external']['email'] is True
        elif name=='members':
            ok=len(json.loads(get(api+'rest/v1/members?select=id&is_active=eq.true')))>=11
        elif name=='image':
            rows=json.loads(get(api+'rest/v1/photos?select=photo_assets(storage_bucket,object_path,sha256,variant)&catalog_code=eq.mirine-000-0'))
            asset=next(x for x in rows[0]['photo_assets'] if x['variant']=='original')
            import hashlib
            ok=hashlib.sha256(get(api+'storage/v1/object/'+asset['storage_bucket']+'/'+asset['object_path'])).hexdigest()==asset['sha256']
        else:
            # Only check the absence of anonymous rows, never log row contents.
            try:ok=json.loads(get(api+'rest/v1/'+name+'?select='+('user_id' if name=='user_roles' else 'created_at')+'&limit=1'))==[]
            except HTTPError as e:
                if e.code not in (401,403):raise
                ok=json.loads(e.read()).get('code')=='42501'
        if not ok:raise ValueError()
        print(name,'PASS',flush=True)
        return True
    except Exception as e:
        print(name,'FAIL',type(e).__name__,getattr(e,'code',''),flush=True)
        return False
if __name__=='__main__':
    key=os.getenv('VITE_SUPABASE_ANON_KEY','')
    if not key:
        key=next(l.split('=',1)[1].strip() for l in Path('.env.production').read_text().splitlines() if l.startswith('VITE_SUPABASE_ANON_KEY='))
    if not key.startswith('sb_publishable_'):raise SystemExit('Expected a publishable key')
    with ThreadPoolExecutor(4) as pool:
        results=list(pool.map(check,'pages catalog feed auth members image profiles favorites owned_photos submissions user_roles moderation_logs'.split()))
    raise SystemExit(0 if all(results) else 1)
