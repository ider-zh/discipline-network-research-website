"""Build raw and simple directed networks after project.py."""
import ctypes as ct
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import sys, time
import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq

start = time.time()
mode = sys.argv[1]
assert mode in ('sample','full','fixture')
output = Path(sys.argv[2] if len(sys.argv)>2 else mode)
output.mkdir()
for folder in ['works','edges']:
    (output/folder).mkdir()
layers=['c0','c1','f','s']
if mode=='fixture':
    files=[output/'tiny.parquet']
    pq.write_table(pa.table(dict(
        wid=[100,200,300,400],y=pa.array([2001,1998,2004,None],pa.int32()),
        type=['article','article','book',None],
        refs=[[100,200,200,999,0],[300],[],[]],
        **{l:[[1,2,2],[2],[],[3]] for l in layers}
    )),files[0])
    dims={l:[(i,str(i)) for i in [1,2,3]] for l in layers}
else:
    files=sorted(Path('projection').glob('*.parquet'))
    if mode=='sample':
        files=[files[i] for i in (0,len(files)//2,-1)]
    dims={}
    for l,kind in zip(layers,['concepts','concepts','fields','subfields']):
        rows=pq.read_table(kind+'.parquet').to_pylist()
        dims[l]=sorted((int(r['id'].split('/')[-1].lstrip('C')),r['display_name']) for r in rows
                       if kind!='concepts' or r['level']==int(l[-1]))
sizes=[pq.ParquetFile(f).metadata.num_rows for f in files]
n=sum(sizes)
if mode=='full':
    assert n==json.load(open('snapshot.json'))['entities']['works']
offsets=np.cumsum([1]+sizes)
threads=min(14,len(files))
lib=ct.CDLL('./graph.so')
ptr=ct.c_void_p
i32=ct.c_int32
for fn,args in [(lib.init,[i32,ptr,i32]),(lib.dictionary,[i32,ct.c_int64,i32]),
                (lib.indexWorks,[i32]*3+[ptr]*4),(lib.edges,[i32]*3+[ptr]*2),
                (lib.finish,[ct.c_char_p])]:
    fn.argtypes=args
    fn.restype=None
deg=np.zeros((n+1,5),np.int32)
lib.init(n,deg.ctypes.data,threads)
for i,l in enumerate(layers):
    for key,(id_,name) in enumerate(dims[l]):
        lib.dictionary(i,id_,key)
json.dump(dims,open(output/'labels.json','x'))
def read(k,columns):
    return pq.ParquetFile(files[k]).read(columns=columns,use_threads=False).combine_chunks()
def arr(col,dtype):
    return col.fill_null(0).to_numpy(zero_copy_only=False).astype(dtype,copy=False)
def task(worker,stage):
    for k in range(worker,len(files),threads):
        base=int(offsets[k])
        size=sizes[k]
        if stage==0:
            t=read(k,['wid','y','type']+layers)
            wid=arr(t['wid'],np.int64)
            years=arr(t['y'],np.int32)
            proxy=pc.not_equal(t['type'],'book').fill_null(False).to_numpy(zero_copy_only=False)
            buffers=[]
            for l in layers:
                ls=t[l].chunk(0)
                buffers.extend([arr(ls.offsets,np.int32),arr(ls.values,np.int64)])
            pointers=(ptr*8)(*[a.ctypes.data for a in buffers])
            lib.indexWorks(worker,base,size,wid.ctypes.data,years.ctypes.data,proxy.ctypes.data,pointers)
        elif stage==1:
            t=read(k,['wid','refs'])
            ls=t['refs'].chunk(0)
            off=arr(ls.offsets,np.int32)
            refs=arr(ls.values,np.int64).copy()
            lib.edges(worker,base,size,off.ctypes.data,refs.ctypes.data)
            keep=refs!=0
            src=np.repeat(arr(t['wid'],np.int64),np.diff(off))[keep]
            table=pa.table(dict(src=src,dst=refs[keep]))
            pq.write_table(table,output/'edges'/files[k].name,use_dictionary=['src'])
        else:
            t=read(k,['wid','y','type'])
            for i,col in enumerate(['in_degree','out_degree','raw_in','raw_out','active_year']):
                t=t.append_column(col,pa.array(deg[base:base+size,i]))
            pq.write_table(t,output/'works'/files[k].name,use_dictionary=['type','y','active_year'])
        if k%100==0:
            print(stage,k,round(time.time()-start),flush=True)

with ThreadPoolExecutor(threads) as pool:
    for stage in range(3):
        futures=[pool.submit(task,i,stage) for i in range(threads)]
        for f in futures:
            f.result()
        if stage==1:
            lib.finish(str(output/'metrics.csv').encode())
            if mode=='fixture':
                assert deg[1:].tolist()==[[0,1,1,3,2001],[1,1,2,1,2001],[1,0,1,0,2004],[0,0,0,0,0]]
                assert pq.read_table(output/'edges'/'tiny.parquet').to_pydict()=={'src':[100,200],'dst':[200,300]}
                assert 'pair,0,0,1,1' in (output/'metrics.csv').read_text()
print('done',mode,n,time.time()-start)
