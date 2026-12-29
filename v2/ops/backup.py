"""Operator-only public schema + V2 storage archive. Never run in a web build."""
import hashlib,json,os,subprocess,sys,shutil
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request,urlopen
from datetime import datetime,timezone

BUCKETS=('mirine-community','mirine-pilot','mirine-v1')
HOST='https://nntwbkawrtvpvtryfmvj.supabase.co'
def sha(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()

def inventory():
    sql="""select coalesce(json_agg(json_build_object('bucket',bucket_id,'name',name,
      'bytes',(metadata->>'size')::bigint,'updated',updated_at) order by bucket_id,name),'[]')
      from storage.objects where bucket_id in ('mirine-community','mirine-pilot','mirine-v1')"""
    return json.loads(subprocess.check_output(['psql','-XAtw','-v','ON_ERROR_STOP=1','-c',sql]))

def download(row,path):
    url=HOST+'/storage/v1/object/authenticated/'+row['bucket']+'/'+quote(row['name'])
    token=os.environ['MIRINE_STORAGE_KEY']
    headers={'apikey':token}
    if token.startswith('eyJ'):headers['Authorization']='Bearer '+token
    with urlopen(Request(url,headers=headers),timeout=60) as response,path.open('xb') as out:
        shutil.copyfileobj(response,out)

def put_objects(folder,rows,fetch):
    objects=folder/'objects'
    objects.mkdir()
    for i,row in enumerate(rows):
        if row['bucket'] not in BUCKETS or '..' in row['name'].split('/'):raise ValueError('Invalid object')
        path=objects/str(i)
        fetch(row,path)
        if path.stat().st_size!=row['bytes']:raise ValueError('Object size mismatch')
        row['sha256']=sha(path)
    return rows

def verify(folder):
    meta=json.loads((folder/'manifest.json').read_text())
    if sha(folder/'public.dump')!=meta['database']:raise ValueError('Database checksum mismatch')
    for i,row in enumerate(meta['objects']):
        if sha(folder/'objects'/str(i))!=row['sha256']:raise ValueError('Image checksum mismatch')
    print('Verified database and',len(meta['objects']),'objects')

def backup(root):
    if not os.getenv('PGSERVICE') or not os.getenv('MIRINE_STORAGE_KEY'):
        raise SystemExit('Configure PGSERVICE and MIRINE_STORAGE_KEY on the private backup host')
    if root.is_relative_to(Path(__file__).resolve().parents[1]):raise SystemExit('Choose a private directory outside the repository')
    os.umask(0o077)
    name=datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    stage=root/(name+'.partial')
    stage.mkdir(parents=True)
    before=inventory()
    if not before:raise ValueError('No V2 objects found')
    dump=stage/'public.dump'
    subprocess.run(['pg_dump','-w','-Fc','-n','public','-f',str(dump)],check=True)
    subprocess.run(['pg_restore','--list',str(dump)],stdout=subprocess.DEVNULL,check=True)
    rows=put_objects(stage,[r.copy() for r in before],download)
    if before!=inventory():raise ValueError('Storage changed during backup. Retry during a quiet window')
    (stage/'manifest.json').write_text(json.dumps(dict(database=sha(dump),objects=rows)))
    verify(stage)
    stage.rename(root/name)

if __name__=='__main__':
    if len(sys.argv)!=3 or sys.argv[1] not in ('backup','verify'):raise SystemExit('backup.py backup|verify DIRECTORY')
    (backup if sys.argv[1]=='backup' else verify)(Path(sys.argv[2]).resolve())
