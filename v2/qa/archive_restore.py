"""Check storage snapshot round trip and detection of a damaged copy on fixture data."""
from pathlib import Path
import tempfile,sys,json,shutil
sys.path.insert(0,str(Path('ops').resolve()))
from backup import put_objects,sha,verify
with tempfile.TemporaryDirectory() as temp:
    root=Path(temp)
    source=Path('public/pilot/0-original.webp')
    row=dict(bucket='mirine-pilot',name=source.name,bytes=source.stat().st_size)
    rows=put_objects(root,[row],lambda _,path:shutil.copyfile(source,path))
    dump=root/'public.dump'
    dump.write_bytes(b'fixture only')
    (root/'manifest.json').write_text(json.dumps(dict(objects=rows,database=sha(dump))))
    verify(root)
    stored=root/'objects/0'
    restored=root/'restored.webp'
    shutil.copyfile(stored,restored)
    assert restored.read_bytes()==source.read_bytes()
    stored.write_bytes(b'broken')
    try:verify(root)
    except ValueError as e:assert 'Image checksum' in str(e)
    else:raise AssertionError('corruption not detected')
    print('PASS image copy, restore and damaged archive rejection')
