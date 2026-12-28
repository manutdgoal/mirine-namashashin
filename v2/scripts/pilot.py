"""Run from v2 with the legacy index.html and mirine-photos-v10.js paths."""
from PIL import Image
from pathlib import Path
import sys,json,base64,hashlib
def read(path,key):
 return json.JSONDecoder().raw_decode(Path(path).read_text().split(key,1)[1])[0]
members=read(sys.argv[1],'const members=')
item=read(sys.argv[1],'const sets=')[0]
assert item['name']=='ダリア' and len(item['shots'])==3 and members[0]['slug']=='mirine'
images=read(sys.argv[2],'installPhotos("mirine-photos",')
root=Path('public/pilot')
root.mkdir(exist_ok=True,parents=True)
files=[]
for i,shot in enumerate(item['shots']):
 for v in ['original','thumbnail']:
  path=root/f'{i}-{v}.webp'
  if v=='original':
   path.write_bytes(base64.b64decode(images[shot['pic']].split(',')[1],validate=True))
   im=Image.open(path)
  else:
   im.thumbnail((144,192))
   im.save(path,quality=82)
  files.append(dict(name=path.name,sha=hashlib.sha256(path.read_bytes()).hexdigest(),size=path.stat().st_size,w=im.width,h=im.height,variant=v,code=f'mirine-000-{i}',source=shot['url']))
manifest=dict(title=item['name'],date=item['date'],url=item['official'],files=files)
(root/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2))
sql=Path('scripts/pilot.template').read_text().replace('@members@',json.dumps([dict(id=m['slug'],name=m['name'],idx=m['index']) for m in members],ensure_ascii=False)).replace('@files@',json.dumps(files)).replace('@url@',item['official'])
Path('supabase/migrations/0003_pilot.sql').write_text(sql)
print(len(members),len(set(f['sha'] for f in files)))
