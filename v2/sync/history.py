"""Retain public observations by Japan calendar day, never by inferred sale date."""
from pathlib import Path
from datetime import datetime, timezone, timedelta
from statistics import median
from collections import defaultdict
import sqlite3, json
root=Path(__file__).resolve().parent
feed=(root.parent/'feed' if (root.parent/'archive').exists() else root.parent/'public/feed')
db=sqlite3.connect(root/'prices.sqlite')
data=json.loads((feed/'latest.json').read_text())
raw=feed/'observations.tmp'
obs=json.loads(raw.read_text()) if raw.exists() else data['prices']
with db:
 db.execute("""create table if not exists observations(
 day text not null, url text not null, series_id integer not null,
 channel text not null, kind text not null, yen integer not null check(yen>0),
 observed_ms integer not null, primary key(day,url)) without rowid""")
 for v in obs:
  day=datetime.fromtimestamp(v['seen']/1000,timezone(timedelta(hours=9))).date().isoformat()
  kind='auction' if v['channel']=='auction' else 'closed' if v['sold'] else 'asking'
  db.execute("""insert into observations values(?,?,?,?,?,?,?)
   on conflict(day,url) do update set yen=excluded.yen,kind=excluded.kind,observed_ms=excluded.observed_ms
   where excluded.observed_ms>observations.observed_ms and excluded.series_id=observations.series_id""",
   (day,v['link'],v['i'],v['channel'],kind,v['price'],v['seen']))
groups=defaultdict(list)
for i,day,ch,kind,yen in db.execute("""select series_id,day,channel,kind,yen from observations
 where day>=date((select max(day) from observations),'-89 days') order by day desc,channel,kind"""):
 groups[i,day,ch,kind].append(yen)
result=defaultdict(list)
for (i,day,ch,kind),values in groups.items():
 result[i].append([day,ch,kind,len(values),min(values),median(values),max(values)])
(feed/'history.json').write_text(json.dumps(result,separators=(',',':'))+'\n')
print('observations',db.execute('select count(*) from observations').fetchone()[0],'series',len(result))
db.close()
raw.unlink(missing_ok=True)
