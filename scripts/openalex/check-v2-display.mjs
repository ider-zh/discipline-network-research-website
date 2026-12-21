// Independently check the emitted shard set, lossless fields, precision metadata and BFS threshold sides.
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
const [stage,display]=process.argv.slice(2);
const load=(root,file)=>readFileSync(join(root,file));
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const version=JSON.parse(load(display,"version.json"));
const raw=load(stage,"checksums.json"),files=load(display,"checksums.json"),policy=load(display,"precision.json");
assert.equal(version.sha256,hash(files));
assert.equal(version.sourceSha256,hash(JSON.stringify(JSON.parse(raw))));
assert.equal(version.precisionSha256,hash(policy));
const input=JSON.parse(raw).files,output=JSON.parse(files).files;
assert.deepEqual(Object.keys(input).sort(),Object.keys(output).sort());
const {fields}=JSON.parse(policy);
for(const f of Object.values(fields)){
  assert.equal(f.display.nonzeroToZero,0);
  assert.equal(f.acrossYears.tied[f.digits-8]+f.sameYear.tied[f.digits-8],0);
}
let count=0,threshold=0,report=0,unchanged=0;
function fixed(a,b){
  if(a===null||typeof a!=="number")assert.equal(a,b);
  if(typeof a==="number")assert(Number.isSafeInteger(a)&&a===b);
  count++;
}
function compare(a,b,kind,key=""){
  if(Array.isArray(a)){
    assert(a.length===b.length);
    for(let i=0;i<a.length;i++)compare(a[i],b[i],kind,key);
  }else if(a!==null&&typeof a==="object"){
    assert(Object.keys(a).length===Object.keys(b).length);
    for(const k of Object.keys(a))compare(a[k],b[k],kind,k);
  }else{
    let field=kind+"."+key;
    if(kind==="cd5"&&key==="cd")field="cd5.example.cd";
    if(kind==="bfs" && !fields[field])field="bfs.strata."+key;
    if(!fields[field]||a===null){fixed(a,b);return}
    const p=fields[field].digits;
    assert(Number.isFinite(b)&&Number(a.toPrecision(p))===b&&(a===0)===(b===0));
    if(key==="reachSE"||key==="meanSE"){
      const cut=key==="reachSE"?.0025:.25;
      assert.equal(a>cut,b>cut);
      threshold++;
    }
    report++;
  }
}
for(const file of Object.keys(input)){
 const out=load(display,file);
 assert(hash(out)===output[file][1]&&out.length===output[file][0]);
 if(input[file][1]===output[file][1]){unchanged++;continue}
 const source=load(join(stage,"web"),file);
 assert.equal(hash(source),input[file][1]);
 const left=JSON.parse(source),right=JSON.parse(out);
 if(file.includes("/pair/")){
   assert.deepEqual(Object.keys(left),Object.keys(right));
   for(const label of Object.keys(left)){
     const a=left[label],b=right[label];
     for (const key of ["forward","reverse","overlap","a","b","c","status"]){
       assert(a[key].length===b[key].length);
       for(let i=0;i<a[key].length;i++)fixed(a[key][i],b[key][i]);
     }
     compare(a.distance,b.distance,"pair","distance");
   }
 }else compare(left,right,file.split("/")[1].replace(".json",""));
}
console.log({validated:Object.keys(input).length,unchanged,checkedFixedValues:count,checkedFloatValues:report,threshold});
