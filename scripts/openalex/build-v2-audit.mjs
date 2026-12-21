// Rehearse a same-origin static build outside the working tree. This does not publish.
import { build } from "vite";
import { readFileSync, readdirSync, existsSync, realpathSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { emitWeb } from "./emit-v2-display.mjs";
import { execFileSync } from "node:child_process";
import { ensure } from "../../src/data/v2.ts";

const start = performance.now();
const elapsed = () => Math.round(performance.now() - start) / 1000;
const [work, flag] = process.argv.slice(2);
const partial = flag === "--non-bfs";
ensure(work && (!flag || partial), "Supply external workspace [--non-bfs]");
const workspace = realpathSync(work),
  here = realpathSync(".");
ensure(
  !workspace.toLowerCase().startsWith(here.toLowerCase() + sep) && workspace !== here,
  "仓库内禁止生成实值",
);
const outDir = join(workspace, "audit-view");
ensure(!existsSync(outDir), "目标目录必须是新的");
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const source = read(join(workspace, "checksums.json"));
const manifest = read("scripts/openalex/v2-candidate.json");
if (partial) delete manifest.archives["bfs.tgz"];
ensure(
  source.version === manifest.version &&
    source.snapshot === manifest.snapshot &&
    source.complete === !partial &&
    !!manifest.archives["bfs.tgz"] === !partial,
  "正式 BFS 或版本缺失",
);
for (const [name, digest] of Object.entries(manifest.archives)) {
  ensure(JSON.stringify(source.archives[name]) === JSON.stringify(digest), "归档指纹错误 " + name);
}
ensure(Object.keys(source.files).length === (partial ? 16309 : 16313), "网页文件数不符");
const web = join(workspace, "web");
const run = (script, args) =>
  execFileSync(process.execPath, ["--experimental-strip-types", "scripts/openalex/" + script, ...args], {
    stdio: "inherit",
    env: { ...process.env, OPENALEX_V2_REVIEW: join(workspace, "review") },
  });
run("check-v2.mjs", partial ? [web, "--non-bfs"] : [web]);
if (!partial) run("check-v2-bfs.mjs", [web, web]);
const verified = elapsed();
console.log("validated", verified);
const displayManifest = { ...manifest, version: manifest.version + "d8" };
process.env.VITE_V2_AUDIT_VERSION = displayManifest.version;
process.env.VITE_V2_BFS = partial ? "0" : "1";
execFileSync(process.execPath, ["node_modules/vue-tsc/bin/vue-tsc.js", "-b"], { stdio: "inherit" });
await build({ mode: "v2-audit", logLevel: "warn", build: { outDir, emptyOutDir: false } });
const compiled = elapsed();
const root = join(outDir, "data", "openalex", displayManifest.version);
const dataVersion = await emitWeb(
  web,
  root,
  source,
  displayManifest,
  process.env.OPENALEX_V2_MEASURE === "1",
);
let total = 0,
  largest = 0,
  count = 0;
for (const entry of readdirSync(outDir, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const file = join(entry.parentPath, entry.name);
  const size = statSync(file).size;
  ensure(
    !/interim|pilot|baseline16|v2-demo|\.tgz$|[\\/]exact[\\/]/i.test(relative(outDir, file)),
    "隔离文件泄漏 " + file,
  );
  total += size;
  largest = Math.max(largest, size);
  count++;
}
ensure(count <= 20000 && largest <= 25 * 1024 * 1024, "超过 Pages 容量");
console.log({
  count,
  total,
  largest,
  verified,
  compiled: compiled - verified,
  staticCopy: elapsed() - compiled,
  totalSeconds: elapsed(),
  version: dataVersion.version,
  complete: source.complete,
});
