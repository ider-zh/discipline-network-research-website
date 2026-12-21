import { z } from "zod";

export const layers = {
  c0: "一级学科 L0",
  c1: "二级学科 L1",
  f: "领域 Field",
  s: "子领域 Subfield",
};
export type Layer = keyof typeof layers;
export const ranges = {
  c0: [0, 19],
  c1: [19, 303],
  f: [303, 329],
  s: [329, 581],
};
export const years = Array.from({ length: 127 }, (_, i) => i + 1900);
export const cohorts = years.slice(0, 121);
export const group = (includeXpac: boolean, cleanTypes: boolean) =>
  (includeXpac ? 0 : 2) + Number(cleanTypes);
export const groupIds = [0, 1, 2, 3];
export type Label = { label: number; name: string; id: number | string };
export type Index = {
  types?: string[];
  years: number[];
  cohorts: number[];
  layers: Record<Layer, Label[]>;
};
export type Values = (number | null)[];
export type Column = Record<string, Values>;

const count = z.number().int().nonnegative().safe();
const value = z.number().finite();
const status = z.union([z.string().min(1), count]);
const annual = <T extends z.ZodTypeAny>(item: T) => z.array(item.nullable()).length(127);
const counts = annual(count),
  measures = annual(value);
const label = z.object({
  label: count,
  id: z.union([count, z.string().min(1)]),
  name: z.string().trim().min(1),
});
const labels = z.array(label).nonempty();
const indexSchema = z.object({
  types: z.array(z.string()).optional(),
  snapshot: z.literal("20261014"),
  partial: z.literal(2026),
  groups: z.array(z.object({ g: count, includeXpac: z.boolean(), cleanTypes: z.boolean() })).length(4),
  years: z.array(count).length(127),
  cohorts: z.array(count).length(121),
  layers: z.object({ c0: labels, c1: labels, f: labels, s: labels }),
});
export function ensure(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}
export function checkIndex(raw: unknown, demo = false): Index {
  const data = indexSchema.parse(raw);
  ensure(
    data.groups.every((r, i) => r.g === i && group(r.includeXpac, r.cleanTypes) === i),
    "组号/XPAC/类型口径错误",
  );
  ensure(
    years.every((y, i) => data.years[i] === y) && cohorts.every((y, i) => data.cohorts[i] === y),
    "年份顺序或范围有误",
  );
  for (const key of Object.keys(layers) as Layer[]) {
    const rows = data.layers[key],
      [lo, hi] = ranges[key];
    ensure(
      (demo || rows.length === hi - lo) &&
        new Set(rows.map((a) => String(a.id))).size === rows.length &&
        rows.every((a, i) => a.label === lo + i && a.label < hi),
      "学科字典不全、重复或错位 " + key,
    );
  }
  return data;
}
export const networkSchema = z.object({
  nodes: counts,
  edges: counts,
  addedNodes: counts,
  addedEdges: counts,
  pre1900Nodes: count.nullable(),
  pre1900Edges: count.nullable(),
  unknownNodes: count.nullable(),
  unknownEdges: count.nullable(),
});
export const subjectSchema = networkSchema.extend({
  inDegree: counts,
  outDegree: counts,
  inWeight: counts,
  outWeight: counts,
  within: counts,
});
export const coverageSchema = z.object({
  covered: counts,
  multi: counts,
  classified: counts,
});
export const entropySchema = z.object({
  H: measures,
  Hnorm: measures,
  nPositive: counts,
  volume: counts,
  status: annual(status),
});
const tail = z.object({
  alpha: measures,
  xmin: counts,
  nTail: counts,
  ks: measures,
  p: measures,
  B: counts,
  llr: measures,
  status: annual(status),
});
export const fitSchema = z.object({ in: tail, out: tail });
export const bfsSchema = z.object({
  reach: measures,
  reachSE: measures,
  mean: measures,
  meanSE: measures,
  strata: annual(
    z.array(
      z.object({
        stratum: z.union([count, z.string()]),
        population: count,
        sample: count,
        weight: value.nullable(),
      }),
    ),
  ),
  status: annual(status),
});
const byCohort = <T extends z.ZodTypeAny>(item: T) => z.array(item.nullable()).length(121);
export const cdSchema = z.object({
  valid: byCohort(count),
  sum: byCohort(value),
  mean: byCohort(value),
  status: byCohort(status),
  example: byCohort(
    z.object({
      wid: z.union([count, z.string()]),
      y: count,
      i: count,
      j: count,
      k: count,
      cd: value,
    }),
  ),
});
export const pairSchema = z.object({
  forward: counts,
  reverse: counts,
  overlap: counts,
  a: counts,
  b: counts,
  c: counts,
  distance: measures,
  status: annual(status),
});
export type Network = z.infer<typeof networkSchema>;
export type Subject = z.infer<typeof subjectSchema>;
export type Pair = z.infer<typeof pairSchema>;
const near = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
export function checkNetwork(n: Network) {
  for (const [arr, delta, base] of [
    [n.nodes, n.addedNodes, n.pre1900Nodes],
    [n.edges, n.addedEdges, n.pre1900Edges],
  ] as const) {
    arr.forEach((v, i) => {
      const prev = i ? arr[i - 1] : base;
      if (prev === null && !i) ensure(delta[i] === null, "缺少 1899 基数，1900 新增须为空");
      if (prev !== null && v !== null) ensure(v >= prev && delta[i] === v - prev, "年度新增错误 " + years[i]);
    });
  }
  n.nodes.forEach((v, i) => {
    if (v !== null && n.edges[i] !== null) ensure(n.edges[i]! <= v * (v - 1), "边数超过简单图上界");
  });
}
export function gdValue(a: number, b: number, c: number, n: number) {
  const status = !a || !b ? 1 : !c ? 2 : Math.min(a, b) === n ? 3 : 0;
  return {
    status,
    distance: status ? null : Math.log(Math.max(a, b) / c) / Math.log(n / Math.min(a, b)),
  };
}
export function checkPair(p: Pair, net: Network, left: Subject, right: Subject) {
  years.forEach((y, i) => {
    const n = net.nodes[i],
      a = p.a[i],
      b = p.b[i],
      c = p.c[i],
      d = p.distance[i],
      shared = p.overlap[i];
    if (shared !== null && left.nodes[i] !== null && right.nodes[i] !== null)
      ensure(shared <= Math.min(left.nodes[i]!, right.nodes[i]!), "作品交集超界 " + y);
    if (a === null || b === null || c === null || n === null) {
      ensure(d === null, "GD 缺少当期分母或集合");
      return;
    }
    ensure(c <= Math.min(a, b) && a + b - c <= n, "来源集合超界 " + y);
    const result = gdValue(a, b, c, n);
    ensure(
      result.distance === null ? d === null : d !== null && near(d, result.distance),
      "GD 使用了错误的 N 或集合 " + y,
    );
    const state = p.status[i];
    if (typeof state === "number") ensure(state === result.status, "GD 状态不一致");
    else ensure((state === "ok") === (d !== null), "GD 空值状态不一致");
  });
}
export function checkMetrics(net: Network, entropy: unknown, fit: unknown, cd: unknown) {
  const h = entropySchema.parse(entropy),
    power = fitSchema.parse(fit),
    scores = cdSchema.parse(cd);
  years.forEach((y, i) => {
    const n = net.nodes[i],
      m = net.edges[i],
      bits = h.H[i],
      norm = h.Hnorm[i],
      positive = h.nPositive[i],
      vol = h.volume[i];
    if (bits !== null)
      ensure(
        n !== null &&
          m !== null &&
          m > 0 &&
          bits >= 0 &&
          positive !== null &&
          positive >= 2 &&
          positive <= n &&
          vol !== null &&
          vol >= m &&
          vol <= 2 * m &&
          vol % 2 === 0 &&
          norm !== null &&
          near(bits / Math.log2(positive), norm),
        "熵归一化或无向度和错误 " + y,
      );
    else ensure(norm === null && h.status[i] !== "ok", "熵缺测状态错误");
    for (const f of [power.in, power.out]) {
      const alpha = f.alpha[i],
        tail = f.nTail[i],
        xmin = f.xmin[i],
        ks = f.ks[i],
        p = f.p[i];
      if (alpha !== null)
        ensure(
          n !== null &&
            m !== null &&
            alpha > 1 &&
            tail !== null &&
            tail > 0 &&
            tail <= n &&
            xmin !== null &&
            xmin >= 1 &&
            tail * xmin <= m &&
            ks !== null &&
            ks >= 0 &&
            ks <= 1,
          "拟合参数错误 " + y,
        );
      else ensure(f.status[i] !== "ok", "拟合缺测状态错误");
      if (p !== null) ensure(p >= 0 && p <= 1, "p 值超界");
    }
  });
  checkCd(scores);
}
export function checkCd(scores: z.infer<typeof cdSchema>) {
  cohorts.forEach((y, i) => {
    const valid = scores.valid[i],
      sum = scores.sum[i],
      mean = scores.mean[i],
      ex = scores.example[i];
    if (valid)
      ensure(
        sum !== null && mean !== null && Math.abs(mean) <= 1 && near(mean, sum / valid),
        "CD5 均值错误 " + y,
      );
    else ensure(mean === null && scores.status[i] !== "ok" && ex === null, "CD5 不能补零");
    if (ex)
      ensure(
        ex.y === y &&
          ex.cd >= -1 &&
          ex.cd <= 1 &&
          ex.i + ex.j + ex.k > 0 &&
          near(ex.cd, (ex.i - ex.j) / (ex.i + ex.j + ex.k)),
        "CD5 示例错误 " + y,
      );
  });
}
export function checkBfs(raw: unknown, net: Network) {
  const b = bfsSchema.parse(raw);
  years.forEach((y, i) => {
    const r = b.reach[i],
      h = b.mean[i],
      strata = b.strata[i];
    if (r === null) ensure(h === null && b.status[i] !== "ok", "BFS 缺测错误");
    else
      ensure(r >= 0 && r <= 1 && (r === 0 ? h === null : h !== null && h >= 1), "BFS 距离或可达率错误 " + y);
    if (strata)
      ensure(
        strata.every(
          (x) =>
            x.sample <= x.population &&
            (x.sample ? x.weight !== null && near(x.weight, x.population / x.sample) : x.weight === null),
        ) && strata.reduce((t, x) => t + x.population, 0) === net.nodes[i],
        "BFS 分层总体错误 " + y,
      );
    for (const x of [b.reachSE[i], b.meanSE[i]]) if (x !== null) ensure(x >= 0, "BFS 标准误不能为负");
  });
}
