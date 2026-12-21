// Offline comparison only. Never writes shards. Node 24, independent compression per file.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync, brotliCompressSync, constants } from "node:zlib";
import assert from "node:assert/strict";
const base = process.argv[2];
const files = [];
const read = (p) => readFileSync(join(base, p + ".json"), "utf8");
const layers = JSON.parse(read("index")).layers;
const versions = ["original", "integerSci", "floatSci", "p4", "p6", "p8"];
const summary = Object.fromEntries(
  versions.map((k) => [
    k,
    { raw: 0, gzip: 0, br: 0, changed: 0, abs: 0, relative: 0, merged: 0, reversed: 0 },
  ]),
);
let adjacent = 0,
  integer = 0,
  decimal = 0;
const series = new Map();
for (let g = 0; g < 4; g++) {
  files.push(g + "/network");
  for (const [layer, labels] of Object.entries(layers)) {
    files.push(g + "/" + layer + "/coverage");
    for (const k of [0, Math.floor(labels.length / 2)]) {
      const l = labels[k].label;
      files.push(g + "/pair/" + l);
    }
    for (const { label } of labels.filter((_, i) => i % Math.ceil(labels.length / 10) === 0)) {
      for (const kind of ["subject", "types", "bands", "fit", "entropy", "cd5"])
        files.push(g + "/" + kind + "/" + label);
      for (const [key, values] of [
        ["H", JSON.parse(read(g + "/entropy/" + label)).H],
        ["alpha", JSON.parse(read(g + "/fit/" + label)).in.alpha],
        ["CD5", JSON.parse(read(g + "/cd5/" + label)).mean],
      ]) {
        values.forEach((v, i) => {
          if (v == null) return;
          const id = [g, layer, key, i].join("-");
          if (!series.has(id)) series.set(id, []);
          series.get(id).push(v);
        });
      }
    }
  }
  for (const field of ["types", "bands", "fit", "entropy", "cd5"]) files.push(g + "/" + field + "/-1");
}
const regex = /"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
const rounded = (x, v) => (v.startsWith("p") ? Number(x.toPrecision(+v[1])) : x);
for (const file of files) {
  const raw = read(file);
  if (file.includes("/pair/")) {
    const rows = Object.values(JSON.parse(raw));
    for (let i = 0; i < 127; i++)
      series.set(
        file + "-" + i,
        rows.map((r) => r.distance[i]).filter((x) => x !== null),
      );
  }
  for (const v of versions) {
    const stats = summary[v];
    const s =
      v === "original"
        ? raw
        : raw.replace(regex, (t) => {
            if (t.startsWith('"')) return t;
            const x = Number(t),
              isCount = !/[.eE]/.test(t);
            if (v === "integerSci") {
              if (isCount) {
                integer++;
                assert(Number.isSafeInteger(x));
              } else decimal++;
            }
            if (isCount !== (v === "integerSci")) return t;
            if (v.endsWith("Sci")) {
              const sci = x.toExponential().replace("e+", "e");
              assert.equal(Number(sci), x);
              return sci;
            }
            const y = rounded(x, v);
            if (y !== x) {
              stats.changed++;
              stats.abs = Math.max(stats.abs, Math.abs(y - x));
              stats.relative = Math.max(stats.relative, Math.abs((y - x) / x));
            }
            return String(y);
          });
    stats.raw += Buffer.byteLength(s);
    stats.gzip += gzipSync(s, { level: 6 }).length;
    stats.br += brotliCompressSync(s, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }).length;
  }
}
for (const a of series.values()) {
  const ordered = [...new Set(a)].sort((a, b) => a - b);
  adjacent += Math.max(0, ordered.length - 1);
  for (const v of versions.slice(3)) {
    const r = ordered.map((x) => rounded(x, v));
    for (let i = 1; i < r.length; i++) {
      if (r[i] === r[i - 1]) summary[v].merged++;
      if (r[i] < r[i - 1]) summary[v].reversed++;
    }
  }
}
console.log(JSON.stringify({ files: files.length, integer, decimal, adjacent, summary }, null, 2));
