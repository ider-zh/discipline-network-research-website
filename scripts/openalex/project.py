"""Run from a fresh output directory. Never write to snapshot."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import json, sys, hashlib, time
import pyarrow.parquet as pq
import duckdb

root = Path(sys.argv[1]).resolve()
start = time.time()
manifest = (root / 'manifest.json').read_bytes()
m = json.loads(manifest)
assert m['date'] == '2026-10-14'
files = {}
for entity in m['entities']:
    kind = entity['entity']
    sub = json.loads((root / kind / 'manifest.json').read_bytes())
    assert sub['date'] == m['date'] and entity['files'] == sub['files']
    for x in entity['files']:
        path = root / x['url'].split('/parquet/')[1]
        assert path.is_relative_to(root / kind) and path not in files
        files[path] = x['meta']
    for metric in ('record_count','content_length'):
        assert sum(x['meta'][metric] for x in entity['files']) == entity[metric] == sub[metric]
assert set(root.rglob('*.parquet')) == set(files)
assert all(sum(x[k] for x in files.values()) == m['meta'][k] for k in m['meta'])
def verify(p):
    assert p.stat().st_size == files[p]['content_length'], p
    f = pq.ParquetFile(p)
    assert f.metadata.num_rows == files[p]['record_count'], p
    if 'works' in p.parts:
        return str(f.schema_arrow)
with ThreadPoolExecutor(12) as pool:
    schemas = set(pool.map(verify,files)) - {None}
print('schemas',len(schemas),'files',len(files),flush=True)
assert len(schemas) == 1
works = sorted(p for p in files if 'works' in p.parts)
db = duckdb.connect(config={'threads':16,'memory_limit':'100GB'})
for kind,cols in [('concepts','id,display_name,level,ancestors parents'),('fields','id,display_name,domain.id parent'),('subfields','id,display_name,field.id parent'),('topics','id,display_name,subfield.id parent,field.id field_id'),('domains','id,display_name')]:
    db.execute(f"create view {kind} as select {cols} from '{root}/{kind}/**/*.parquet'")
print(db.sql('select level,count(*) from concepts group by 1 order by 1').fetchall())
sql = """select substring(id,23)::bigint wid, publication_year y, type,
  list_transform(referenced_works,r->coalesce(substring(r,23)::bigint,0)) refs,
  referenced_works_count declared,
  list_transform(list_filter(concepts,x->x.level=0 and x.score>0),x->substring(x.id,23)::bigint) c0,
  list_transform(list_filter(concepts,x->x.level=1 and x.score>0),x->substring(x.id,23)::bigint) c1,
  len(concepts) concept_n,
  list_transform(topics,x->substring(x.field.id,29)::int) f,
  list_transform(topics,x->substring(x.subfield.id,32)::int) s,
  list_transform(topics,x->substring(x.id,23)::int) t,
  substring(primary_topic.id,23)::int pt
from read_parquet(?)"""
for i in [0,len(works)//2,-1]:
    p = str(works[i])
    print(db.execute(sql+' limit 1',[p]).fetchone().__str__()[:400])
    assert db.execute("select count(*) from ("+sql+" limit 5000) where wid is null or wid<=0 or (len(f)>0 and f[1] not in (select substring(id,29)::int from fields))",[p]).fetchone()[0] == 0
print('checked',time.time()-start,flush=True)
if '--full' not in sys.argv:
    sys.exit()
out = Path('projection')
out.mkdir()
for kind in ['concepts','fields','subfields','topics','domains']:
    db.execute(f"copy {kind} to '{kind}.parquet'")
json.dump(dict(sha256=hashlib.sha256(manifest).hexdigest(),date=m['date'],**m['meta'],parquet=len(files),works=len(works),objects=sum(p.is_file() for p in root.rglob('*')),entities={x['entity']:x['record_count'] for x in m['entities']}),open('snapshot.json','x'))
Path('works-schema.txt').write_text(schemas.pop())
def project(i):
    p = works[i]
    dest = out / f'{i:04d}.parquet'
    cur = db.cursor()
    cur.execute(f"copy ({sql}) to '{dest}' (format parquet, compression snappy, row_group_size 65536)",[str(p)])
    assert pq.ParquetFile(dest).metadata.num_rows == files[p]['record_count']
    cur.close()
    return files[p]['record_count']
with ThreadPoolExecutor(8) as pool:
    rows=0
    for i,n in enumerate(pool.map(project,range(len(works)))):
        rows+=n
        if i%50==0:
            print(i,rows,round(time.time()-start),flush=True)
print('done',rows,round(time.time()-start))
