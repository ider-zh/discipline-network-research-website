import { checkIndex, type Layer, type Values } from "../data/v2";
import { root, loadSeries, curves } from "../data/v2Charts";
import type { Metric } from "./catalog";
import labels from "./labels.json";

export const version = "20261014-v2-rc2d8";
export const getIndex = async () => checkIndex(await loadSeries(root + "index.json"));
export type Index = Awaited<ReturnType<typeof getIndex>>;
export function label(n: number, name: string, i: number) {
  return (labels as Record<number, string[]>)[n]?.[i] || name;
}
export const shapes = [
  "M-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0",
  "M-4 -4h8v8h-8Z",
  "M0 -5L5 4H-5Z",
  "M0 -6L5 0L0 6L-5 0Z",
];
const tint = [
  "#006860",
  "#973363",
  "#3957a0",
  "#ce5420",
  "#397500",
  "#ad322e",
  "#7d5806",
  "#7147a0",
  "#136b9c",
  "#755243",
  "#097e94",
  "#555b25",
  "#78601b",
  "#42526b",
  "#9b3d48",
  "#2d688b",
  "#057457",
  "#99256d",
  "#555276",
  "#142c31",
];
export function style(n: number) {
  const c = n < 0 ? 19 : n;
  return {
    color: tint[c] || "hsl(" + Math.round((c * 137.508) % 360) + " 58% 36%)",
    dash: ["", "9 3", "2 3", "9 3 2 3", "5 3"][Math.floor(c / 4) % 5],
    shape: c % 4,
  };
}
export const percent = (x: number | null) => {
  if (x == null) return null;
  const [base, e] = String(x).split("e");
  return Number(base + "e" + (Number(e || 0) + 2));
};
const int = new Intl.NumberFormat("en-US");
export const exact = (x: number | null) =>
  x == null ? "—" : Number.isSafeInteger(x) ? int.format(x) : String(x);
export function pretty(x: number | null, digits = 4) {
  if (x == null || Number.isSafeInteger(x)) return exact(x);
  if (Math.abs(x) < 0.0001)
    return x
      .toExponential(digits - 1)
      .replace(/\.?0+e/, "e")
      .replace("e-", "e−");
  return String(Number(x.toPrecision(digits)));
}
export function formatted(nums: Values, raw = false) {
  if (raw) return nums.map(exact);
  const buckets = new Map<string, Set<number>>();
  for (const x of nums)
    if (x != null) {
      const s = pretty(x);
      if (!buckets.has(s)) buckets.set(s, new Set());
      buckets.get(s)!.add(x);
    }
  const out = new Map<number, string>();
  for (const vs of buckets.values()) {
    let d = 4;
    while (d < 17 && new Set(Array.from(vs, (x) => pretty(x, d))).size < vs.size) d++;
    vs.forEach((x) => out.set(x, pretty(x, d)));
  }
  return nums.map((x) => (x == null ? "—" : out.get(x)!));
}
export function rank(items: { n: number; x: number | null }[], hidden: number[], raw = false) {
  const sorted = [...items].sort(
    (a, b) =>
      Number(hidden.includes(a.n)) - Number(hidden.includes(b.n)) ||
      Number(a.x == null) - Number(b.x == null) ||
      Number(b.x) - Number(a.x) ||
      a.n - b.n,
  );
  const strings = formatted(
    sorted.map((v) => v.x),
    raw,
  );
  let place = 0;
  return sorted.map(({ n, x }, i) => {
    if (i === 0 || x !== sorted[i - 1].x) place = i + 1;
    return { n, x, place: x == null || hidden.includes(n) ? null : place, text: strings[i] };
  });
}
type Row = Record<string, Values>;
export type Series = {
  n: number;
  values: Values;
  source: Values;
  key: string;
  context: Row;
  status: (number | string | null)[];
  styles: ReturnType<typeof style>;
};
export async function collect(
  index: Index,
  m: Metric,
  g: number,
  l: Layer,
  ns: number[],
  reference: number,
  key: string,
  bin: number,
  signal: AbortSignal,
) {
  const base = root + g + "/",
    scope = m.spec.source;
  const net = m.id === "gd" ? await loadSeries(base + "network.json") : null;
  const list = index.layers[l];
  const tasks = new Map<string, { n: number; swapped: boolean; key: string; prefix?: string }[]>();
  for (const n of ns) {
    const target = list.find((x) => x.label === n),
      ref = list.find((x) => x.label === reference);
    const curve = curves(m.spec, l, list, scope === "pair" ? ref : target, target)[0];
    const swapped = scope === "pair" && reference > n;
    const column = m.id === "flows" && swapped ? (key === "forward" ? "reverse" : "forward") : key;
    if (!tasks.has(curve.file)) tasks.set(curve.file, []);
    tasks.get(curve.file)!.push({ n, key: column, swapped, prefix: curve.prefix });
  }
  const result = new Map<number, Series>(),
    jobs = Array.from(tasks);
  // Limit concurrent triangular shards, retaining only the requested pairs.
  const worker = async () => {
    while (jobs.length && !signal.aborted) {
      const [path, targets] = jobs.shift()!;
      const data = await loadSeries(base + path + ".json");
      if (signal.aborted) return;
      for (const { n, key: field, prefix, swapped } of targets) {
        const item = prefix ? (data[prefix] as Record<string, unknown>) : data;
        let context = (scope === "fit" ? item[field] : item) as Row;
        if (net)
          context = {
            ...context,
            a: swapped ? context.b : context.a,
            b: swapped ? context.a : context.b,
            N: net.nodes as Values,
          };
        let source = context[field];
        if (scope === "types" && !Object.hasOwn(item, field)) source = index.years.map(() => 0);
        if (scope === "bands") source = (item[field] as Values[]).map((r) => r[bin]);
        if (m.id === "normalized" || scope === "fit" || scope === "bfs") {
          const part = scope === "bfs" ? "bfs" : scope + "-" + Math.floor((n + 1) / 16);
          const precision = await loadSeries("/data/openalex/precision-rc2/" + g + "-" + part + ".json");
          if (scope === "bfs") context = { ...context, ...(precision as Row) };
          source =
            scope === "bfs"
              ? context[field]
              : (precision[n] as Row)[scope === "fit" ? field + ".alpha" : field];
        }
        if (
          !Array.isArray(source) ||
          source.length !== (m.id === "cd" ? 121 : 127) ||
          source.some((value) => value !== null && !Number.isFinite(value))
        ) throw Error("Invalid annual values");
        result.set(n, {
          n,
          key: field,
          source,
          context,
          status: context.status || [],
          values: m.id === "reach" ? source.map(percent) : source,
          styles: style(n),
        });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs.length, 6) }, worker));
  return ns.map((n) => result.get(n)!);
}
