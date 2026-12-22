import type { Label, Layer, Values } from "../data/v2";

// Resolve OpenAlex Concept IDs against the active snapshot, never by translated name.
const computerScience = 41008148;
const physics = 121332964;
const concepts = [
  computerScience, 33923547, physics, 86803240, 71924100, 185592680,
  127413603, 192562407, 39432304, 127313418,
];
export function defaults(list: Label[], layer: Layer, metric: string) {
  const byId = new Map(list.map((item) => [Number(item.id), item.label]));
  const labels = list.map((item) => item.label);
  const ordered = layer === "c0"
    ? [...new Set([...concepts.flatMap((id) => byId.has(id) ? [byId.get(id)!] : []), ...labels])]
    : labels;
  const ref = layer === "c0" ? byId.get(metric === "gd" ? physics : computerScience) : undefined;
  return { ref: ref ?? ordered[0], subjects: ordered.slice(0, 10) };
}

export function degreeTicks(max: number) {
  const step = max <= 30 ? (max === 18 ? 3 : 5) : 50;
  const ticks = [0];
  for (let n = step; n <= max - step / 2; n += step) ticks.push(n);
  return [...ticks, max];
}

export function coverage(n: number | null, max: number) {
  if (n == null || !max) return "—";
  return (100 * n / max).toFixed(1).replace(/\.0$/, "") + "%";
}

// A missing observation is not evidence that two curves overlap.
export function overlaps(rows: { values: Values }[], at: number) {
  const counts = new Map<number, number>();
  const paths = new Map<string, number>();
  for (const { values } of rows) {
    const n = values[at];
    if (n == null) continue;
    counts.set(n, (counts.get(n) ?? 0) + 1);
    if (!values.includes(null)) {
      const path = values.join(",");
      paths.set(path, (paths.get(path) ?? 0) + 1);
    }
  }
  return { year: Math.max(0, ...counts.values()), full: Math.max(0, ...paths.values()) };
}

export type NeighborRow = [number, Values, Values];
export function neighbors(rows: NeighborRow[], incoming: boolean, at: number) {
  return rows.map(([label, from, to]) => ({ label, count: (incoming ? from : to)[at] }))
    .filter((r): r is { label: number; count: number } => r.count != null && r.count > 0)
    .sort((a, b) => b.count - a.count || a.label - b.label);
}
