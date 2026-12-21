// Offline, lossless projection of the pinned site exports. Sources stay read-only.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../public/", import.meta.url));
const archive = join(root, "data/openalex/history-v1");
const check = process.argv.includes("--check");

async function original(path, sha256) {
  const bytes = (await readFile(join(root, path), "utf8")).replaceAll("\r\n", "\n");
  assert.equal(createHash("sha256").update(bytes).digest("hex"), sha256, path);
  return JSON.parse(bytes);
}

const manifest = await original("data/manifest.json", "a0c4872a29ef8428612a0c2ab957d25b39f2b768d12a6676ba073570248ed11f");
const output = new Map();
const directions = ["In", "Out", "Undirected"];
const years = Array.from({ length: 123 }, (_, i) => i + 1900);
for (const { file, sha256, chart } of manifest.datasets) {
  if (!["openalex-node-edge", "openalex-entropy"].includes(chart)) continue;
  const input = await original(file, sha256);
  if (chart === "openalex-node-edge") {
    const growth = {};
    for (const key of ["node", "edge", "fos", "node_dx", "edge_dx", "fos_dx"]) {
      const { x, y, title } = input[key];
      assert.deepEqual(x.map(Number), key.startsWith("fos") ? years.slice(1) : years);
      assert.equal(y.length, x.length);
      assert(y.every(Number.isSafeInteger));
      growth[key] = { years: x.map(Number), values: y, title };
    }
    output.set("base/growth", growth);
    continue;
  }

  const [, family, slug] = file.match(/\/(degreeEntropy|structEntropy)\/([a-z_]+)\.json$/);
  const subject = slug[0].toUpperCase() + slug.slice(1).replaceAll("_", " ");
  const columns = family === "degreeEntropy"
    ? { E: "operators/degree" }
    : { E: "operators/structure", SE: "operators/normalized", Length: "base/size" };
  const consumed = [];
  for (const direction of directions) {
    for (const [suffix, target] of Object.entries(columns)) {
      const key = direction + suffix;
      const values = input[key];
      assert.equal(values.length, years.length, file + " " + key);
      assert(values.every(Number.isFinite));
      consumed.push(key);
      const name = target + "/" + direction;
      if (!output.has(name)) output.set(name, { years, series: {} });
      const { series } = output.get(name);
      assert(!Object.hasOwn(series, subject));
      series[subject] = values;
    }
  }
  assert.deepEqual(consumed.sort(), Object.keys(input).sort());
}

assert.equal(output.size, 13);
for (const [name, data] of output) {
  if (data.series) assert.equal(Object.keys(data.series).length, name.startsWith("operators/degree/") ? 38 : 25);
  const path = join(archive, name + ".json");
  const json = JSON.stringify(data) + "\n";
  if (check) assert.equal((await readFile(path, "utf8")).replaceAll("\r\n", "\n") === json, true, name);
  else {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, json);
  }
}
console.log(check ? "Verified 64 historical sources and 13 projections." : "Wrote 13 historical projections.");