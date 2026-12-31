"""Build the V2 fallback from one public GitHub revision in a new scratch directory.
This tool never pushes or authenticates. Publish only the listed files after checking main.
"""
import concurrent.futures
import json
from pathlib import Path
import re
import sqlite3
import subprocess
import sys

INPUTS = ('sync/run.mjs', 'sync/diagnostics.mjs', 'sync/sources.mjs',
          'sync/check.mjs', 'sync/history.py', 'archive/catalog.bin')
OUTPUTS = ('feed/latest.json', 'feed/history.json', 'sync/prices.sqlite')
ROOT = Path('v2')


def download(path):
    dest = ROOT / path
    dest.parent.mkdir(parents=True, exist_ok=True)
    url = 'https://raw.githubusercontent.com/manutdgoal/mirine-namashashin/' + revision + '/v2/' + path
    subprocess.run(['curl','-fsS','--proto','=https','--max-time','90','--connect-timeout','15',
                    '--retry','1','--retry-connrefused','-o',str(dest),url],check=True)


def snapshot():
    return json.loads((ROOT / OUTPUTS[0]).read_text())


def count():
    with sqlite3.connect('file:v2/sync/prices.sqlite?mode=ro',uri=True) as db:
        assert db.execute('pragma quick_check').fetchone()[0]=='ok'
        return db.execute('select count(*) from observations').fetchone()[0]


if __name__=='__main__':
    if len(sys.argv)!=2 or not re.fullmatch('[0-9a-f]{40}',sys.argv[1]):
        raise SystemExit('Pass the exact main commit SHA')
    revision=sys.argv[1]
    ROOT.mkdir(exist_ok=False)
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        list(pool.map(download, INPUTS+OUTPUTS))
    original={p:(ROOT/p).read_bytes() for p in OUTPUTS}
    old=snapshot()
    before=count()
    subprocess.run(['node','v2/sync/check.mjs'],check=True)
    subprocess.run(['node','v2/sync/run.mjs','--backup'],check=True)
    new=snapshot()
    if old==new:
        print('No changes')
        sys.exit(0)
    subprocess.run(['node','v2/sync/check.mjs'],check=True)
    assert old['roster']==new['roster'] and old.get('reviews')==new.get('reviews')
    for prev in old['status']:
        s=next(v for v in new['status'] if v['channel']==prev['channel'])
        if prev==s:
            continue
        assert s['via']=='backup' and s['checked']>prev['checked']
        assert s['success']>=prev['success']
        if s['failures']:
            assert s['success']==prev['success']
    if (ROOT/'feed/observations.tmp').exists():
        subprocess.run([sys.executable,'v2/sync/history.py'],check=True)
    assert count()>=before
    ids=lambda d:{r['i'] for r in d['releases']}
    links=lambda d:{(p['i'],p['link']) for p in d['previews']}
    assert ids(old)<=ids(new)
    print('Release entries added',len(ids(new)-ids(old)))
    print('Preview links added',len(links(new)-links(old)),'retired',len(links(old)-links(new)))
    print('Validated outputs for',revision)
    for path in OUTPUTS:
        if (ROOT/path).read_bytes()!=original[path]:
            print('v2/'+path,subprocess.check_output(['git','hash-object','v2/'+path],text=True).strip())
