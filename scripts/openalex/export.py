"""Verify the two graph conventions. Export compact browser data and operator tables."""
from pathlib import Path
import duckdb,json,sys,time
root=Path(sys.argv[1])
root.mkdir()
db=duckdb.connect(config={'threads':14,'memory_limit':'55GB'})
q=lambda s:db.execute(s).fetchall()
def save(name,obj):
    with (root/(name+'.json')).open('x') as f:
        json.dump(obj,f,separators=(',',':'),allow_nan=False)
def parquet(name,sql):
    q(f"copy ({sql}) to '{root}/{name}.parquet' (format parquet)")
def mapping(sql):
    return dict(q(sql))

snapshot=json.load(open('snapshot.json'))
quality=json.load(open('quality.json'))
dims=json.load(open('full/labels.json'))
q("create view w as select * from 'full/works/*.parquet'")
q("create table m as select metric,l,i,j,sum(n)::bigint n from 'full/metrics.csv' group by all")
stats=mapping("select metric,n from m where l=-1 and metric not like '%ear'")
n,total_i,total_o,ri,ro,isolated,raw_isolated=q("""select count(*),sum(in_degree),sum(out_degree),sum(raw_in),sum(raw_out),
 countif(in_degree+out_degree=0),countif(raw_in+raw_out=0) from w""")[0]
assert n==quality['n']==snapshot['entities']['works']
assert total_i==total_o==stats['edges']==q("select count(*) from 'full/edges/*.parquet'")[0][0]
assert ri==ro==stats['raw']-stats['missing']-stats['invalid']==total_i+stats['self']+stats['repeated']
assert stats['raw']==quality['references_n']
stats.update(nodes=n,isolated=isolated,rawIsolated=raw_isolated,internal=ri)
print(stats)
parquet('types',"select type,count(*) works,sum(in_degree)::bigint incoming,sum(out_degree)::bigint outgoing from w group by type")
buckets={}
parts=[]
for prefix in ['','raw_']:
    for key,expr in [('in',prefix+'in_degree' if not prefix else 'raw_in'),('out',prefix+'out_degree' if not prefix else 'raw_out'),('total','raw_in+raw_out' if prefix else 'in_degree+out_degree')]:
        k=prefix+key
        part=f"select '{k}' direction,{expr} degree,count(*) works from w group by degree"
        parts.append(part)
q("create table hist as "+' union all '.join(parts))
parquet('degree','select * from hist order by direction,degree')
for k,num,weighted in q("select direction,sum(works),sum(works*degree) from hist group by direction"):
    assert num==n and weighted==(ri if k.startswith('raw') else total_i)*(2 if 'total' in k else 1)
    buckets[k]=q(f"""select case when degree=0 then 0 else (1::bigint << floor(log2(degree))::int) end lo,
      sum(works)::bigint from hist where direction='{k}' group by lo order by lo""")
save('degree',buckets)
print('degree ok')
q("""create table annual as with nodes as (
 select coalesce(y,0) yr,count(*) added,countif(type!='book') proxyAdded from w group by 1
), active as (select active_year yr,count(*) activated from w where active_year>0 group by 1),
links as (select i yr, sum(if(metric='year',n,0)) added_edges, sum(if(metric='proxyYear',n,0)) proxyEdges,
 sum(if(metric='rawYear',n,0)) rawEdges from m where l=-1 and metric like '%ear' group by 1)
select yr, added,added_edges,activated,proxyAdded,proxyEdges,rawEdges,
 sum(added) over years as nodes, sum(added_edges) over years as edges,
 sum(activated) over years as active_nodes, sum(proxyAdded) over years as proxy_nodes,
 sum(proxyEdges) over years as proxy_edges, sum(rawEdges) over years as internal_edges
from nodes left join links using(yr) left join active using(yr)
where yr>0 window years as (order by yr) order by yr""")
parquet('annual','select * from annual')
annual=q('select yr,nodes,coalesce(edges,0),coalesce(active_nodes,0),proxy_nodes,coalesce(proxy_edges,0),coalesce(internal_edges,0) from annual where yr>=1900')
assert annual[-1][1]+quality['year_missing']==n
assert annual[-1][2]+q("select coalesce(sum(n),0) from m where metric='year' and i=0")[0][0]==total_i
save('annual',annual)
print('2022',next(r for r in annual if r[0]==2022))
layers={}
q('create table dim(l int, k int,id bigint,name varchar,works bigint)')
for l,layer in enumerate(dims):
    met=mapping(f"select metric,n from m where l={l} and metric!='pair'")
    counts=mapping(f"select label_id,count(*) from 'members/{layer}.parquet' group by label_id")
    rows=[(l,k,id_,name,counts.get(id_,0)) for k,(id_,name) in enumerate(dims[layer])]
    db.executemany('insert into dim values (?,?,?,?,?)',rows)
    met.update(labels=len(rows),observed=sum(r[-1]>0 for r in rows),assignments=sum(counts.values()))
    assert 0<=met['multi']<=met['covered']<=n and met['covered']<=met['assignments']
    assert met['assignments']==sum(r[-1] for r in rows),set(counts)-{r[2] for r in rows}
    assert met['unknown']==0
    layers[layer]=met
q("""create table flows as select m.l,a.id src,b.id dst,n weight
 from m join dim a on a.l=m.l and a.k=i join dim b on b.l=m.l and b.k=j where metric='pair'""")
parquet('flows','select * from flows order by l,src,dst')
q("""create table disciplines as with ins as (
 select l,dst id,count(*) indegree,sum(weight)::bigint incoming from flows where src!=dst group by all),
 outs as (select l,src id,count(*) outdegree,sum(weight)::bigint outgoing from flows where src!=dst group by all),
 self as (select l,src id,weight from flows where src=dst)
 select d.*,coalesce(indegree,0) indegree,coalesce(outdegree,0) outdegree,
 coalesce(incoming,0) incoming,coalesce(outgoing,0) outgoing,coalesce(weight,0) within_weight
 from dim d left join ins using(l,id) left join outs using(l,id) left join self using(l,id)""")
parquet('disciplines','select * from disciplines order by l,id')
for l,(layer,met) in enumerate(layers.items()):
    rows=q(f"select id,name,works,indegree,outdegree,incoming,outgoing,within_weight from disciplines where l={l} order by works desc,id")
    flows=q(f"select src,dst,weight from flows where l={l} order by weight desc,src,dst")
    pairs=sum(a!=b for a,b,w in flows)
    weight=sum(w for a,b,w in flows if a!=b)
    within=sum(w for a,b,w in flows if a==b)
    sums=[sum(r[i] for r in rows) for i in range(3,8)]
    assert sums==[pairs,pairs,weight,weight,within]
    assert met['classified']<=total_i and met['classified']<=weight+within
    met.update(pairs=pairs,weight=weight,within=within)
    save(layer,dict(rows=rows,flows=flows))
    print(layer,met)
save('summary',dict(version='20261014-v1',snapshot=snapshot,quality=quality,stats=stats,layers=layers))
