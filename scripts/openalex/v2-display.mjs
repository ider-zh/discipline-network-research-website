// Accept only the validated 20261014 series. Numeric columns are identified by schema, never by token spelling.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
const blank = () => ({ count: 0, changed: 0, nonzeroToZero: 0, maxAbs: 0, maxRel: 0 });
const rank = () => ({ comparisons: 0, tied: Array(10).fill(0) });
export function rounded(x, p) {
  return x === null ? null : Number(x.toPrecision(p));
}
function error(stats, x, y) {
  if (x === null) return;
  assert(Number.isFinite(x) && Number.isFinite(y));
  stats.count++;
  if (x === y) return;
  stats.changed++;
  if (!y) stats.nonzeroToZero++;
  stats.maxAbs = Math.max(stats.maxAbs, Math.abs(y - x));
  stats.maxRel = Math.max(stats.maxRel, Math.abs((y - x) / x));
}
function columns(kind, obj, visit) {
  const keys = (row, keys, prefix = kind) => {
    for (const k of keys) visit(prefix + "." + k, row[k]);
  };
  if (kind === "pair") {
    for (const row of Object.values(obj)) visit("pair.distance", row.distance);
  }
  if (kind === "entropy") keys(obj, ["H", "Hnorm"]);
  if (kind === "fit") for (const d of ["in", "out"]) keys(obj[d], ["alpha", "ks", "llr", "mean", "p"]);
  if (kind === "cd5") {
    keys(obj, ["sum", "mean"]);
    const examples = obj.example.map((x) => x?.cd ?? null);
    visit("cd5.example.cd", examples);
    obj.example.forEach((x, i) => {
      if (x) x.cd = examples[i];
    });
  }
  if (kind === "bfs") {
    keys(obj, ["direct", "reach", "unreachable", "mean", "reachSE", "meanSE"]);
    for (const h of [0, 1, 2, 3])
      for (const k of ["weight", "meanReached", "meanDistanceSum", "reachVar", "meanVar"]) {
        const rows = obj.strata.map((a) => a?.find((s) => s.stratum === h));
        const values = rows.map((r) => r?.[k] ?? null);
        visit("bfs.strata." + k, values);
        rows.forEach((r, i) => {
          if (r) r[k] = values[i];
        });
      }
  }
}
// Rounding is monotone, so preserving adjacent distinct values preserves all strict ranks.
function compare(values, stats) {
  const sorted = Float64Array.from(values.filter((v) => v !== null)).sort();
  for (let j = 1; j < sorted.length; j++) {
    const a = sorted[j - 1],
      b = sorted[j];
    if (a === b) continue;
    stats.comparisons++;
    if (b - a > Math.max(Math.abs(a), Math.abs(b)) * 1.01e-7) continue;
    for (let p = 8; p <= 17; p++) {
      const x = rounded(a, p),
        y = rounded(b, p);
      assert(x <= y);
      if (x === y) stats.tied[p - 8]++;
    }
  }
}
export function precisionPlan(web, complete) {
  const fields = {};
  const read = (path) => JSON.parse(readFileSync(join(web, path + ".json"), "utf8"));
  const layers = Object.values(read("index").layers);
  for (let g = 0; g < 4; g++) {
    for (const labels of [...layers, [{ label: -1 }]]) {
      const byYear = new Map();
      function collect(name, values) {
        const f = (fields[name] ??= { p8: blank(), display: blank(), acrossYears: rank(), sameYear: rank() });
        compare(values, f.acrossYears);
        if (!byYear.has(name))
          byYear.set(
            name,
            values.map(() => []),
          );
        const rows = byYear.get(name);
        for (let i = 0; i < values.length; i++) {
          const x = values[i];
          if (x === null) continue;
          error(f.p8, x, rounded(x, 8));
          rows[i].push(x);
        }
      }
      for (const { label } of labels) {
        for (const kind of ["entropy", "fit", "cd5", ...(label === -1 ? [] : ["pair"])])
          columns(kind, read(g + "/" + kind + "/" + label), collect);
        if (complete && label === -1) columns("bfs", read(g + "/bfs"), collect);
      }
      for (const [name, rows] of byYear) for (const row of rows) compare(row, fields[name].sameYear);
    }
    console.log("precision", g);
  }
  for (const f of Object.values(fields)) {
    const i = f.acrossYears.tied.findIndex((v, j) => !v && !f.sameYear.tied[j]);
    assert(i >= 0);
    f.digits = i + 8;
  }
  return fields;
}
export function displayBytes(bytes, file, fields) {
  const kind = file.split("/")[1]?.replace(".json", "");
  if (!["entropy", "fit", "cd5", "pair", "bfs"].includes(kind)) return bytes;
  const row = JSON.parse(bytes);
  columns(kind, row, (name, values) => {
    const f = fields[name];
    for (let i = 0; i < values.length; i++) {
      const x = values[i],
        y = rounded(x, f.digits);
      error(f.display, x, y);
      values[i] = y;
    }
  });
  return Buffer.from(JSON.stringify(row));
}
