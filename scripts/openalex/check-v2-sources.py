"""Read final BFS source records, independent draws and web aggregates without modifying any source."""
from pathlib import Path
from collections import defaultdict, Counter
from math import sqrt, isclose
from statistics import variance
import tarfile
import csv
import json
import io
import sys
import hashlib

archive,web=map(Path,sys.argv[1:3])
def check(actual,expected):
    assert isclose(float(actual),float(expected),rel_tol=1e-8,abs_tol=1e-26),(actual,expected)
def rows(file):
    with (archive/"results"/file).open(encoding="utf8",newline="") as stream:
        yield from csv.DictReader(stream)
pins={line.split()[1]:line.split()[0] for line in (archive/"SHA256SUMS.frontend").read_text(encoding="utf-8-sig").splitlines() if line.strip()}
assert len(pins)==5
for name in ("core.tgz","pairs.tgz","bands.tgz","exact.tgz","bfs.tgz"):
    with (archive/name).open("rb") as src:
        assert hashlib.file_digest(src,"sha256").hexdigest()==pins[name]
print("5 independent SHA-256 pins passed")
final,redraw=defaultdict(list),defaultdict(list)
with tarfile.open(archive/"paths.tgz","r|gz") as inputs:
    for m in inputs:
        if m.name=="sources_final.csv":
            group=final
        elif m.name.startswith(("checkpoint/repeat_","checkpoint/anomaly_")) and m.name.endswith(".csv"):
            group=redraw
        else:continue
        for row in csv.DictReader(io.StringIO(inputs.extractfile(m).read().decode("utf8"))):
            g,y,h,w,d,r,t,mx=map(int,row.values())
            assert (1 if d<10 else 2 if d<50 else 3)==h and 0<d<=r<=t and 0<mx<=r
            group[g,y,h].append((w,r,t))

annual={(int(r["g"]),int(r["year"])):r for r in rows("work_path_annual.csv")}
strata={(int(r["g"]),int(r["year"]),int(r["stratum"])):r for r in rows("strata_annual.csv")}
assert len(annual)==508 and len(strata)==2032
def calculate(g,y,groups,draw):
    n=sum(h["population"] for h in groups)
    denominator=n*(n-1)
    total=distance=0
    sample=set()
    for row in groups:
        h,P,m=row["stratum"],row["population"],row["sample"]
        rec=draw[g,y,h]
        if not h:
            assert m==0 and row["weight"] is None
            continue
        if draw is final:assert len(rec)==m and m in (16,32)
        else:assert len(rec)==16
        for w,_,_ in rec:
            assert w not in sample
            sample.add(w)
        avg=sum(r for w,r,t in rec)/len(rec)
        hops=sum(t for w,r,t in rec)/len(rec)
        if draw is final:
            check(avg,row["meanReached"])
            check(hops,row["meanDistanceSum"])
            check(row["weight"],P/m)
        total+=P*avg
        distance+=P*hops
    mean=distance/total
    se=[0,0]
    for row in groups[1:]:
        h,P=row["stratum"],row["population"]
        rec=draw[g,y,h]
        m=len(rec)
        multiplier=P*P*(1-m/P)/m
        contributions=[multiplier*variance(r for w,r,t in rec)/denominator**2,
                       multiplier*variance(t-mean*r for w,r,t in rec)/total**2]
        if draw is final:
            for key,x in zip(["reachVar","meanVar"],contributions):
                check(row[key],x)
        for i,x in enumerate(contributions):se[i]+=x
    return dict(reach=total/denominator,mean=mean,reachSE=sqrt(se[0]),meanSE=sqrt(se[1]),sources=len(sample))
byYear={}
sizes=Counter()
for g in range(4):
    b=json.loads((web/str(g)/"bfs.json").read_bytes())
    for i,y in enumerate(range(1900,2027)):
        groups=b["strata"][i]
        for h,row in enumerate(groups):
            for k,x in row.items():
                s=strata[g,y,h][k]
                if x is None:assert not s
                else:check(x,s)
        for k,x in calculate(g,y,groups,final).items():
            check(b[k][i],x)
            check(annual[g,y][k],x)
        sizes[b["sources"][i]]+=1
        if (g,y,1) in redraw:
            byYear[g,y]=calculate(g,y,groups,redraw)
print("BFS",sizes,sum(k*v for k,v in sizes.items()),"redraw groups",len(byYear))
assert sizes=={48:462,64:46} and len(byYear)==48
diffs=defaultdict(list)
for row in rows("redraw.csv"):
    g,y,key=int(row["g"]),int(row["year"]),row["metric"]
    check(row["independent"],byYear[g,y][key])
    check(row["se_independent"],byYear[g,y][key+"SE"])
    check(row["final"],annual[g,y][key])
    delta=float(row["baseline16"])-float(row["independent"])
    check(row["difference"],delta)
    diffs[key].append((abs(delta),g,y))
for metric,limit in [("reach",.0025),("mean",.25)]:
    print(metric,"over trigger",sum(float(row[metric+"SE"])>limit for row in annual.values()),"largest redraw gap",max(diffs[metric]))
print("2024 g2 h1 under a million",*[sum(r<1000000 for _,r,_ in src[2,2024,1][:16]) for src in [final,redraw]])
