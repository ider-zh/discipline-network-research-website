// Candidate mode only reads local files. Fixture output is isolated from public/.
import { readFileSync, mkdirSync, writeFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { sampleFiles, memberships, selectedWork } from "./v2-fixture.ts";
import {
  checkIndex,
  ensure,
  years,
  groupIds,
  networkSchema,
  subjectSchema,
  checkNetwork,
  checkMetrics,
  checkBfs,
  coverageSchema,
  checkPair,
} from "../../src/data/v2.ts";
import { lower } from "../../src/data/v2Bands.ts";
function checkBands(bands, net, fit, g, label) {
  ensure(JSON.stringify(bands.lower) === JSON.stringify(lower), "分箱边界错位");
  for (const d of ["in", "out"]) {
    const rows = bands[d];
    ensure(rows.length === 127, "分箱年份缺项");
    const exact =
      process.env.OPENALEX_V2_REVIEW && !demo
        ? JSON.parse(
            readFileSync(
              join(process.env.OPENALEX_V2_REVIEW, String(g), "exact", String(label), d + ".json"),
              "utf8",
            ),
          )
        : null;
    if (exact) ensure(exact.length === 127, "精确频表年份缺项");
    rows.forEach((row, i) => {
      ensure(
        row.length === lower.length &&
          row.every(count) &&
          row.reduce((a, b) => a + b, 0) === net.nodes[i] &&
          (demo || row[0] === fit[d].zero[i]),
        "度频总数不符 " + years[i],
      );
      if (!exact) return;
      const [ks, fs] = exact[i],
        derived = lower.map(() => 0);
      ensure(ks.length === fs.length, "度值与频数长度不一致");
      let volume = 0,
        bucket = 0;
      for (let j = 0; j < ks.length; j++) {
        const k = ks[j],
          f = fs[j];
        ensure(count(k) && count(f) && (!j || k > ks[j - 1]), "精确频表格式错误");
        while (bucket + 1 < lower.length && k >= lower[bucket + 1]) bucket++;
        derived[bucket] += f;
        volume += k * f;
      }
      ensure(
        volume === net.edges[i] &&
          derived.every((n, j) => n === row[j]) &&
          (ks.at(-1) ?? 0) === fit[d].maximum[i],
        "分箱、最大度或度和错误 " + years[i],
      );
      totals.exact++;
    });
  }
}

const [arg, flag] = process.argv.slice(2);
const partial = flag === "--non-bfs";
const emit = flag === "--emit";
const demo = arg === "--fixture";
ensure(arg && (!flag || (demo ? emit : partial)), "Supply web [--non-bfs], or --fixture [--emit]");
const visited = new Set();
const totals = {
  exact: 0,
  fits: 0,
  insufficient: 0,
  cohorts: 0,
  validCD: 0,
  pairs: 0,
  gd: [0, 0, 0, 0],
  above1: 0,
};
const count = (n) => Number.isSafeInteger(n) && n >= 0;
function auditMetrics(net, fit, cd, types, names, g) {
  for (const [key, column] of Object.entries(types)) {
    ensure(names.includes(key) && (!(g % 2) || (key.trim() && !/book/i.test(key))), "非法作品类型 " + key);
    ensure(
      column.length === 127 && column.every((v, i) => count(v) && (!i || v >= column[i - 1])),
      "类型累计错误",
    );
  }
  years.forEach((y, i) => {
    const n = net.nodes[i],
      m = net.edges[i];
    ensure(Object.values(types).reduce((s, a) => s + a[i], 0) === n, "类型总和错误 " + y);
    for (const f of [fit.in, fit.out]) {
      if (i === 0)
        for (const key of ["zero", "positive", "maximum", "mean"])
          ensure(f[key].length === 127, "缺失年度度统计 " + key);
      const z = f.zero[i],
        p = f.positive[i],
        max = f.maximum[i],
        mean = f.mean[i];
      ensure(
        count(z) &&
          count(p) &&
          count(max) &&
          z + p === n &&
          max <= Math.max(n - 1, 0) &&
          max <= m &&
          p * max >= m &&
          p <= m &&
          (n ? mean !== null && Math.abs(mean - m / n) < 1e-6 : mean === null),
        "度与边不符 " + y,
      );
      if (f.status[i] === "ok") {
        ensure(
          f.B[i] === 99 &&
            f.p[i] > 0 &&
            Math.abs(f.p[i] * 100 - Math.round(f.p[i] * 100)) < 1e-6 &&
            f.llr[i] !== null &&
            f.llr[i] <= 1e-6 &&
            f.nTail[i] >= 1000 &&
            f.nTail[i] <= p &&
            f.xmin[i] <= max &&
            f.alpha[i] > 1,
          "拟合或自举参数错误 " + y,
        );
        totals.fits++;
      } else {
        ensure(
          f.status[i] === "insufficient_tail" &&
            ["alpha", "xmin", "ks", "nTail", "p", "B", "llr"].every((k) => f[k][i] === null),
          "幂律缺值错误 " + y,
        );
        totals.insufficient++;
      }
    }
    if (i >= 121) return;
    if (!i) for (const k of ["n", "zero", "noRef"]) ensure(cd[k].length === 121, "CD5 队列长度错误");
    ensure(
      [cd.n[i], cd.zero[i], cd.noRef[i], cd.valid[i]].every(count) &&
        cd.n[i] === net.addedNodes[i] &&
        cd.n[i] === cd.valid[i] + cd.zero[i] + cd.noRef[i] &&
        cd.status[i] === (cd.valid[i] ? "ok" : "no_valid") &&
        !!cd.example[i] === !!cd.valid[i],
      "CD5 队列或样例错误 " + y,
    );
    totals.cohorts++;
    if (cd.valid[i]) totals.validCD++;
  });
}
const files = demo ? sampleFiles() : null;
if (demo) {
  const tags = memberships(
    [
      [19, 0.3],
      [2, 0.299],
      [21, 0.28],
      [22, 1],
    ],
    [
      [303, 329],
      [303, 329],
    ],
  );
  ensure(tags.size === 5 && [0, 1, 19, 303, 329].every((k) => tags.has(k)), "阈值、父级或去重失败");
  ensure(
    [null, "  ", "handBook", "BOOK-review"].every((x) => !selectedWork(1, false, x)) &&
      !selectedWork(2, true, "article"),
    "类型或 XPAC 筛选错误",
  );
}
let path;
const read = (file) => {
  path = file + ".json";
  visited.add(path);
  const data = files ? files.get(path) : JSON.parse(readFileSync(join(arg, path), "utf8"));
  ensure(data && !("demo" in data && !demo), "缺失文件或混入演示数据");
  return data;
};
function verify() {
  const rawIndex = read("index");
  const index = checkIndex(rawIndex, demo);
  const nets = [];
  for (const g of groupIds) {
    const get = (file) => read(g + "/" + file);
    const metrics = (label, net) => {
      const entropy = get("entropy/" + label),
        fit = get("fit/" + label),
        cd = get("cd5/" + label);
      checkMetrics(net, entropy, fit, cd);
      checkBands(get("bands/" + label), net, fit, g, label);
      if (!demo) {
        const types = get("types/" + label);
        path = g + "/label/" + label;
        auditMetrics(net, fit, cd, types, rawIndex.types, g);
      }
    };
    const net = networkSchema.parse(get("network"));
    checkNetwork(net);
    nets.push(net);
    for (const prior of [
      [0, 1],
      [0, 2],
      [1, 3],
      [2, 3],
    ])
      if (prior[1] === g) {
        for (const key of ["nodes", "edges", "addedNodes", "addedEdges"])
          net[key].forEach((v, i) => {
            const parent = nets[prior[0]][key][i];
            if (v !== null && parent !== null) ensure(v <= parent, "组嵌套不成立 " + key + years[i]);
          });
      }
    if (!partial) checkBfs(get("bfs"), net);
    metrics(-1, net);
    for (const [layer, labels] of Object.entries(index.layers)) {
      const coverage = get(layer + "/coverage");
      const cov = coverageSchema.parse(coverage);
      const rows = labels.map(({ label }) => {
        const row = subjectSchema.parse(get("subject/" + label));
        checkNetwork(row);
        metrics(label, row);
        return row;
      });
      const sums = rows.map(() =>
        Object.fromEntries(
          ["inDegree", "outDegree", "inWeight", "outWeight", "sources"].map((k) => [
            k,
            years.map(() => (k === "sources" ? null : 0)),
          ]),
        ),
      );
      const add = (i, j, y, w) => {
        for (const [r, k] of [
          [sums[i], "out"],
          [sums[j], "in"],
        ]) {
          for (const field of ["Degree", "Weight"]) {
            const a = r[k + field];
            if (w === null) a[y] = null;
            else if (a[y] !== null) a[y] += field === "Degree" ? Number(w > 0) : w;
          }
        }
      };
      for (let i = 0; i < labels.length - 1; i++) {
        const pairs = get("pair/" + labels[i].label);
        ensure(Object.keys(pairs).length === labels.length - 1 - i, "学科对缺项");
        for (let j = i + 1; j < labels.length; j++) {
          const p = pairs[labels[j].label];
          ensure(
            p &&
              ["a", "b", "c", "distance", "forward", "reverse", "overlap", "status"].every(
                (k) => Array.isArray(p[k]) && p[k].length === 127,
              ) &&
              p.distance.every((v) => v === null || Number.isFinite(v)),
            "学科对数组错误",
          );
          checkPair(p, net, rows[i], rows[j]);
          totals.pairs++;
          years.forEach((year, t) => {
            ensure(
              [p.forward[t], p.reverse[t], p.overlap[t], p.a[t], p.b[t], p.c[t], p.status[t]].every(count),
              "学科对原始计数缺失 " + year,
            );
            totals.gd[p.status[t]]++;
            if (p.distance[t] > 1) totals.above1++;
            add(i, j, t, p.forward[t]);
            add(j, i, t, p.reverse[t]);
            for (const [r, v] of [
              [i, p.a[t]],
              [j, p.b[t]],
            ])
              if (v !== null) {
                const sources = sums[r].sources;
                ensure(sources[t] === null || sources[t] === v, "同科去重来源不一致 " + year);
                sources[t] = v;
              }
          });
        }
      }
      if (!demo) {
        ensure(!Object.keys(get("pair/" + labels.at(-1).label)).length, "层末学科对必须为空");
        ensure(coverage.memberships.length === 127 && coverage.incidences.length === 127, "覆盖长度错误");
      }
      years.forEach((year, t) => {
        const c = cov.covered[t],
          m = cov.multi[t],
          n = net.nodes[t],
          e = net.edges[t],
          classified = cov.classified[t];
        if (c !== null && m !== null && n !== null) ensure(m <= c && c <= n, "覆盖越界 " + year);
        if (classified !== null && e !== null) ensure(classified <= e, "可分类边超界 " + year);
        if (!demo)
          ensure(
            count(c) &&
              count(m) &&
              count(classified) &&
              coverage.memberships[t] === rows.reduce((s, r) => s + r.nodes[t], 0) &&
              coverage.memberships[t] >= c + m &&
              coverage.incidences[t] === rows.reduce((s, r) => s + r.within[t] + r.outWeight[t], 0) &&
              coverage.incidences[t] >= classified,
            "学科归属或引用全计数不一致 " + year,
          );
        rows.forEach((r, i) => {
          if (r.nodes[t] !== null && c !== null) ensure(r.nodes[t] <= c, "学科作品数超界 " + year);
          ensure(r.within[t] === r.edges[t], "内引与对角线不符 " + year);
          for (const k of ["inDegree", "outDegree", "inWeight", "outWeight"]) {
            if (sums[i][k][t] !== null && r[k][t] !== null)
              ensure(
                sums[i][k][t] === r[k][t],
                "方向或跨科度权错误 " + k + " " + year + " label=" + labels[i].label,
              );
          }
        });
      });
    }
    console.log("g=" + g + " · 127 年度 / 121 队列 / 四层 · 通过");
  }
  if (!demo) {
    const names = readdirSync(arg, { recursive: true, withFileTypes: true })
      .filter((d) => d.isFile() && d.name.endsWith(".json"))
      .map((d) => join(d.parentPath, d.name));
    const known = new Set([...visited].map((f) => join(arg, f)));
    const extra = names.filter((f) => !known.has(f));
    ensure(!extra.length, "存在未验收文件 " + extra.slice(0, 5).join(", "));
    console.log({
      files: visited.size,
      bfs: partial ? "未交付，未验收" : "已检查",
      ...totals,
    });
  }
}
try {
  verify();
} catch (error) {
  console.error(path, error.issues?.slice(0, 3) ?? error.message);
  process.exitCode = 1;
}
if (!process.exitCode && emit && files)
  for (const [file, data] of files) {
    const dest = join("dist-v2-preview", "v2-demo", file);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, JSON.stringify(data));
  }
