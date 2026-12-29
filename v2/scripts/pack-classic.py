"""One-time conversion: python scripts/pack-classic.py directory-of-list-scripts"""
import sys,json,gzip,base64,hashlib
from pathlib import Path
target=Path("public/archive")
target.mkdir(exist_ok=True)
source=json.load(gzip.open("public/classic/catalog-v1.bin"))
sets=sum((source[k] for k in ("sets","akariSets","hinanoSets","moekaSets","extraSets")),[])
members=source["members"]
for m in members:
    slug=m["slug"]
    m.pop("file",None)
    raw=(Path(sys.argv[1])/(slug+"-list-v10.js")).read_text()
    images=json.loads(raw[raw.index("{"):raw.rindex("}")+1])
    assert set(images)=={f"tn/{x['i']}.webp" for x in sets if x["i"]//1000==m["index"]}
    parts=m["thumbnails"]=[]
    buf=bytearray()
    entries=[]
    def flush():
        name=slug+"-"+hashlib.sha256(buf).hexdigest()[:16]+".bin"
        (target/name).write_bytes(buf)
        parts.append(dict(file=name,entries=entries.copy()))
        buf.clear()
        entries.clear()
    for key,url in images.items():
        data=base64.b64decode(url.split(",")[1],validate=True)
        assert data[:4]==b"RIFF" and data[8:12]==b"WEBP"
        if len(buf)+len(data)>325000:flush()
        entries.append([key,len(data)])
        buf.extend(data)
    if buf:flush()
catalog=dict(members=members,series=sets,offline=source["offline"])
(target/"catalog.bin").write_bytes(gzip.compress(json.dumps(catalog,ensure_ascii=False,separators=(',',':')).encode(),mtime=0))
