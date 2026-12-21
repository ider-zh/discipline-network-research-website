"""Independent SQL checks and per-year observed labels, run after export.py."""
import duckdb,json,sys,hashlib
from pathlib import Path
out=Path(sys.argv[1])
summary=json.load(open(out/'summary.json'))
db=duckdb.connect(config={'threads':14,'memory_limit':'55GB'})
q=lambda s:db.execute(s).fetchall()
q("create view p as select * from 'projection/*.parquet'")
q("create view w as select * from 'full/works/*.parquet'")
q("create table annual_labels(layer varchar,yr int,observed bigint,covered bigint)")
for key,met in summary['layers'].items():
    coverage,multi,assignments=q(f"""select countif(k>0),countif(k>1),sum(k)
      from (select len(list_distinct({key})) k from p)""")[0]
    assert (coverage,multi,assignments)==(met['covered'],met['multi'],met['assignments'])
    q(f"""insert into annual_labels with first_seen as (
      select id,min(y) first_yr from (select y,unnest({key}) id from p where y>0) group by id
    ), counts as (
      select y,countif(len({key})>0) n from p where y>0 group by y
    ) select '{key}',y,(select count(*) from first_seen where first_yr<=y),
    sum(n) over(order by y) from counts""")
    print(key,coverage,multi,assignments)
q(f"copy annual_labels to '{out}/annual_labels.parquet'")
q("create table sample_edges as select * from 'full/edges/1880.parquet' limit 10000")
q("create table sample_ids as select src wid from sample_edges union select dst from sample_edges")
q("create table sample_works as select wid,refs from p semi join sample_ids using(wid)")
assert q("""select count(*) from sample_edges join sample_works a on src=a.wid
 join sample_works b on dst=b.wid where list_contains(a.refs,dst) and src!=dst""")[0][0]==10000
print('verified 10000 source and target IDs')
report={}
for name,glob in [('works','full/works/*.parquet'),('edges','full/edges/*.parquet'),('projection','projection/*.parquet')]+[(p.stem,str(p)) for p in [*Path('members').glob('*.parquet'),*out.glob('*.parquet'),*Path('.').glob('*.parquet')]]:
    report[name]=dict(files=glob,rows=q(f"select count(*) from '{glob}'")[0][0],
        schema={c:t for c,t,*_ in q(f"describe select * from '{glob}'")})
json.dump(dict(version=summary['version'],manifest=summary['snapshot']['sha256'],tables=report,
               exports={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in out.glob('*.json')}),
          open('operator-manifest.json','x'),indent=2)
