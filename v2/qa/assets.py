"""Validate the built manifest and every member pack, offline."""
import gzip
import json
from pathlib import Path

root=Path('dist/archive')
catalog=json.loads(gzip.decompress((root/'catalog.bin').read_bytes()))
series=catalog['series']
assert len({row['i'] for row in series})==len(series)
assert all(len(row['shots'])==row['n'] for row in series)
seen=set()
sizes=[]
for member in catalog['members']:
    total=0
    for group in member['thumbnails']:
        data=(root/group['file']).read_bytes()
        offset=0
        for key,n in group['entries']:
            assert key not in seen and n>12,key
            seen.add(key)
            picture=data[offset:offset+n]
            assert picture[:4]==b'RIFF' and picture[8:12]==b'WEBP',key
            assert int.from_bytes(picture[4:8],'little')+8==n,key
            offset+=n
        assert offset==len(data),group['file']
        total+=offset
    sizes.append(total)
print('Members, sets, thumbnails:',len(sizes),len(series),len(seen))
print('Thumbnail bytes: total, largest member, largest three:',sum(sizes),max(sizes),sum(sorted(sizes)[-3:]))
