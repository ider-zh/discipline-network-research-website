"""Offline local staging only. No upload, repository output, DNS or deployment."""
from pathlib import Path
import argparse
import hashlib
import json
import os
import re
import tarfile
import time

HERE=Path(__file__).resolve().parent
SITE=HERE.parents[1]
def require(ok, message):
    if not ok:
        raise ValueError(message)

def expected():
    parts={name+".tgz":set() for name in ["core","pairs","exact","bands","bfs"]}
    parts["core.tgz"].add("web/index.json")
    for g in range(4):
        prefix=f"web/{g}/"
        parts["bfs.tgz"].add(prefix+"bfs.json")
        parts["core.tgz"].add(prefix+"network.json")
        for layer in ["c0","c1","f","s"]:
            parts["core.tgz"].add(prefix+layer+"/coverage.json")
        for label in range(-1,581):
            for name in ["entropy","fit","cd5","types"]:
                parts["core.tgz"].add(f"{prefix}{name}/{label}.json")
            if label>=0:
                parts["core.tgz"].add(f"{prefix}subject/{label}.json")
                parts["pairs.tgz"].add(f"{prefix}pair/{label}.json")
            parts["bands.tgz"].add(f"{prefix}bands/{label}.json")
            for d in ["in","out"]:
                parts["exact.tgz"].add(f"{prefix}exact/{label}/{d}.json")
    return parts

def unpack(src, digest, allowed, target, records):
    dirs={str(p).replace("\\","/") for f in allowed for p in Path(f).parents if p!=Path(".")}
    seen=set()
    with src.open("rb") as stream:
        require(os.fstat(stream.fileno()).st_size==digest[0] and hashlib.file_digest(stream,"sha256").hexdigest()==digest[1],"长度或 SHA-256 错误 "+src.name)
        stream.seek(0)
        with tarfile.open(fileobj=stream,mode="r|gz") as tar:
            for m in tar:
                require(m.name not in seen,"重复条目 "+m.name)
                seen.add(m.name)
                if m.isdir():
                    require(m.name in dirs,"目录越界 "+m.name)
                    continue
                require(m.isfile() and not m.issparse() and m.name in allowed and 0<m.size<=25*1024*1024,"禁止条目 "+m.name)
                # Only ordinary files from a generated allowlist. Never apply tar paths or metadata directly.
                name=m.name[4:]
                dest=target/name
                dest.parent.mkdir(parents=True,exist_ok=True)
                require(dest.resolve().is_relative_to(target.resolve()),"输出越界")
                data=tar.extractfile(m).read()
                require(len(data)==m.size,"文件截断")
                with dest.open("xb") as out:
                    out.write(data)
                records[name]=[m.size,hashlib.sha256(data).hexdigest()]
    require(not allowed-seen,"缺少文件 "+str(sorted(allowed-seen)[:3]))

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("source",type=Path)
    parser.add_argument("workspace",type=Path)
    parser.add_argument("--non-bfs",action="store_true",help="Isolated incomplete rehearsal only")
    parser.add_argument("--manifest",type=Path,default=HERE/"v2-candidate.json")
    args=parser.parse_args()
    start=time.monotonic()
    manifest=json.loads(args.manifest.read_text(encoding="utf8"))
    version=manifest["version"]
    require(manifest["snapshot"]=="20261014" and re.fullmatch("20261014-v2-[a-z0-9]+",version),"版本错误")
    wanted=expected()
    if args.non_bfs:
        del wanted["bfs.tgz"]
        manifest["archives"].pop("bfs.tgz",None)
    require(set(wanted)==set(manifest["archives"]),"缺少正式 bfs.tgz 或包含额外归档，拒绝构建")
    hashes=(args.source/"SHA256SUMS.frontend").read_text(encoding="utf-8-sig").splitlines()
    independent={line.split()[1]:line.split()[0] for line in hashes if line.strip()}
    for name,(_,checksum) in manifest["archives"].items():
        require(independent.get(name)==checksum,"外部校验清单不一致 "+name)
    workspace=args.workspace.resolve()
    require(not workspace.is_relative_to(SITE) and not workspace.exists(),"必须选择仓库外未使用的目录")
    for f in wanted:
        require((args.source/f).is_file(),"缺件 "+f)
    workspace.mkdir(parents=True)
    records={}
    for name,files in wanted.items():
        exact=name=="exact.tgz"
        target=workspace/("review" if exact else "web")
        catalog={} if exact else records
        unpack(args.source/name,manifest["archives"][name],files,target,catalog)
        print(name,len(files),sum(x[0] for x in catalog.values()),"max",max(x[0] for x in catalog.values()),round(time.monotonic()-start,2),flush=True)
    report={**manifest,"complete":not args.non_bfs,"files":records}
    (workspace/"checksums.json").write_text(json.dumps(report,sort_keys=True,separators=(",",":")),encoding="utf8")
    (workspace/"extraction-time.txt").write_text(str(time.monotonic()-start))
    print("Verified archives. Validation and local viewer build are separate gates.",flush=True)
if __name__=="__main__":
    main()
