"""Normalize direct memberships once, retaining native keys and source topic arrays."""
import duckdb, json, time, sys
from pathlib import Path
db=duckdb.connect(config={'threads':10,'memory_limit':'45GB'})
start=time.time()
out=Path('members')
out.mkdir()
db.execute("create view p as select * from 'projection/*.parquet'")
def row(sql):
    r=db.execute(sql)
    return dict(zip([x[0] for x in r.description],r.fetchone()))
info=row("""select count(*) n, countif(concept_n>0) any_concept, countif(len(t)>0) any_topic,
  count(pt) primary_topic, countif(pt is distinct from t[1]) primary_mismatch,
  countif(declared is distinct from coalesce(len(refs),0)) reference_mismatch,
  countif(y is null) year_missing, countif(y>2026) future_year,
  countif(type is null) type_missing, countif(type='book') books,
  countif(len(refs)>0) referencing_works, sum(len(refs)) references_n, min(y) min_year, max(y) max_year
  from p""")
print(info,round(time.time()-start))
assert info['n']==json.load(open('snapshot.json'))['entities']['works']
for layer in ['c0','c1','f','s']:
    db.execute(f"""copy (select wid,unnest(list_distinct({layer})) as label_id from p)
      to 'members/{layer}.parquet' (format parquet, compression snappy)""")
    print(layer,round(time.time()-start))
info.update(row("""select count(*) topic_dictionary, countif(t.field_id is distinct from s.parent) dictionary_disagreement
  from 'topics.parquet' t left join 'subfields.parquet' s on t.parent=s.id"""))
info.update(row("""with observed as (
    select unnest(t) topic_id, unnest(f) field_id, unnest(s) subfield_id from p
  ), occurrences as (select topic_id,field_id,subfield_id,count(*) n from observed group by all),
  dict as (select substring(id,23)::int topic_id,substring(field_id,29)::int field_id,
  substring(parent,32)::int subfield_id from 'topics.parquet')
  select sum(n) topic_assignments, coalesce(sum(n) filter(where dict.topic_id is null),0) topic_disagreement
  from occurrences left join dict using(topic_id,field_id,subfield_id)"""))
deleted=Path(sys.argv[1])/'works/deleted_ids.csv.gz'
info.update(row(f"""with deleted as (
  select substring(work_id,23)::bigint wid from read_csv_auto('{deleted}'))
  select count(*) deleted_overlap from p semi join deleted using(wid)"""))
json.dump(info,open('quality.json','x'))
print(info,round(time.time()-start))
