// Local preview only. No production IDs, values or archived time series.
import { lower, binIndex } from "../../src/data/v2Bands.ts";
import { years, cohorts, type Layer } from "../../src/data/v2.ts";
type Triple = [number, number, number];
type D = [number, number, number, number, number, number, number | null, number];

const labels = {
  c0: [0, 1, 2],
  c1: [19, 20, 21],
  f: [303, 304, 305],
  s: [329, 330, 331, 332],
};
const names = ["甲", "乙", "丙", "丁"];
const calendar = [
  1880, 1890, 1900, 1901, 1915, 1928, 1941, 1950, 1964, 1973, 1984, 1996, 2001, 2006, 2010, 2012, 2014, 2015,
  2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027, 0,
];
type Edge = [number, number];

export function memberships(direct: [number, number][], topics: [number, number][]) {
  const result = new Set<number>();
  const parents: Record<number, number[]> = { 19: [0, 1], 20: [1], 21: [2] };
  for (const [label, score] of direct) {
    if (label > 21 || score < 0.3) continue;
    result.add(label);
    for (const p of parents[label] ?? []) result.add(p);
  }
  for (const [field, subfield] of topics) {
    result.add(field);
    result.add(subfield);
  }
  return result;
}
const works = calendar.flatMap((year, i) =>
  Array.from({ length: 3 }, (_, j) => {
    const id = 3 * i + j;
    const t = (i + j) % 4,
      u = (t + 1) % 4;
    const topic = (k: number): [number, number] => [303 + Math.min(k, 2), 329 + k];
    return {
      id,
      year,
      xpac: id % 5 === 2,
      type: ["article", "review", "article", " Book-Chapter ", "dataset", " ", "article", null, "article"][
        id % 9
      ],
      tags: memberships(
        [
          [id % 3, 0.3],
          [19 + ((i + j) % 3), j === 2 ? 0.29 : 0.6],
          [25, 1],
        ],
        id % 6 === 0 ? [] : [topic(t), topic(t), topic(u)],
      ),
    };
  }),
);
const refs: Edge[] = works.flatMap(({ id }) => {
  const targets = [id - 1, id - 3, id - 6, Math.floor(id / 2), id % 7];
  if (id % 8 === 3) targets.push(id + 1);
  return [...new Set(targets)]
    .filter((x) => x >= 0 && x < works.length && x !== id)
    .map((x) => [id, x] as Edge);
});
export function selectedWork(g: number, xpac: boolean, type: string | null) {
  return (g < 2 || !xpac) && (!(g % 2) || (!!type?.trim() && !/book/i.test(type)));
}

// An intentionally small illustrative estimate, never a candidate fit.
function estimate(values: number[]) {
  const tail = values.filter((x) => x >= 1);
  if (new Set(tail).size < 2) return null;
  const alpha = 1 + tail.length / tail.reduce((s, k) => s + Math.log(k / 0.5), 0);
  const ks = Math.max(
    ...tail.map((k) =>
      Math.abs(tail.filter((x) => x > k).length / tail.length - ((k + 0.5) / 0.5) ** (1 - alpha)),
    ),
  );
  return { alpha, ks, nTail: tail.length, xmin: 1 };
}

function sampleBfs(ids: number[], links: Map<number, Set<number>>, g: number) {
  if (ids.length < 2) return null;
  const strata = [0, 1, 10, 50, Infinity];
  const report = [
    {
      stratum: 0,
      population: ids.filter((u) => !links.get(u)!.size).length,
      sample: 0,
      weight: null as number | null,
    },
  ];
  let pairs = 0,
    total = 0,
    seed = 20261014 + g;
  for (let i = 1; i < 4; i++) {
    const population = ids.filter((u) => {
      const d = links.get(u)!.size;
      return d >= strata[i] && d < strata[i + 1];
    });
    if (!population.length) continue;
    const size = Math.min(2, population.length);
    report.push({
      stratum: i,
      population: population.length,
      sample: size,
      weight: population.length / size,
    });
    for (let j = 0; j < size; j++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const k = j + (seed % (population.length - j));
      [population[j], population[k]] = [population[k], population[j]];
      const queue = [population[j]],
        dist = new Map([[queue[0], 0]]);
      for (const u of queue)
        for (const v of links.get(u)!)
          if (!dist.has(v)) {
            const d = dist.get(u)! + 1;
            dist.set(v, d);
            queue.push(v);
            pairs += population.length / size;
            total += (d * population.length) / size;
          }
    }
  }
  return {
    strata: report,
    reach: pairs / (ids.length * (ids.length - 1)),
    mean: pairs ? total / pairs : null,
  };
}

function fixture(g: number, year: number) {
  const eligible = works.filter((w) => selectedWork(g, w.xpac, w.type));
  const all = new Set(eligible.map((x) => x.id));
  const ids = eligible.filter((w) => !year || (w.year && w.year <= year)).map((w) => w.id);
  const keep = new Set(ids);
  const graph = refs.filter(([a, b]) => keep.has(a) && keep.has(b));
  const edgeYear = ([a, b]: Edge) => works[a].year && works[b].year && Math.max(works[a].year, works[b].year);
  const links = new Map(ids.map((u) => [u, new Set<number>()]));
  for (const [a, b] of graph) links.get(a)!.add(b);
  const cutoff = Math.min(year || 2025, 2025) - 5;
  const scores = new Map<number, { wid: string; y: number; i: number; j: number; k: number; cd: number }>();
  for (const u of ids) {
    const y = works[u].year,
      cited = links.get(u)!;
    if (!y || y > cutoff || !cited.size) continue;
    let i = 0,
      j = 0,
      k = 0;
    for (const v of ids) {
      if (works[v].year <= y || works[v].year > y + 5) continue;
      const r = links.get(v)!,
        b = [...r].some((x) => cited.has(x));
      if (r.has(u)) {
        if (b) j++;
        else i++;
      } else if (b) k++;
    }
    if (i + j + k)
      scores.set(u, {
        wid: "demo-" + u,
        y,
        i,
        j,
        k,
        cd: (i - j) / (i + j + k),
      });
  }
  function metrics(label: number, nodes: number[], edges: Edge[]) {
    const incoming = new Map(nodes.map((u) => [u, 0])),
      outgoing = new Map(incoming);
    const neighbors = new Map(nodes.map((u) => [u, new Set<number>()]));
    for (const [a, b] of edges) {
      incoming.set(b, incoming.get(b)! + 1);
      outgoing.set(a, outgoing.get(a)! + 1);
      neighbors.get(a)!.add(b);
      neighbors.get(b)!.add(a);
    }
    const degrees = [...neighbors.values()].map((x) => x.size).filter(Boolean);
    const vol = degrees.reduce((a, b) => a + b, 0);
    const bits = vol ? degrees.reduce((s, d) => s - (d / vol) * Math.log2(d / vol), 0) : null;
    const entropy = {
      nPositive: degrees.length,
      H: bits,
      Hnorm: bits === null ? null : bits / Math.log2(degrees.length),
      volume: vol,
      status: bits === null ? "no_edges" : "ok",
    };
    const hist = (degrees: Map<number, number>) => {
      const row = lower.map(() => 0);
      for (const k of degrees.values()) row[binIndex(k)]++;
      return row;
    };
    const bands = { in: hist(incoming), out: hist(outgoing) };
    const fit = {
      in: estimate([...incoming.values()]),
      out: estimate([...outgoing.values()]),
    };
    const eligibleIds = eligible.filter((w) => label === -1 || w.tags.has(label));
    const selectedIds = new Set(eligibleIds.map((w) => w.id));
    const cd5 = year
      ? []
      : cohorts.map((y) => {
          const valid = nodes.filter((u) => works[u].year === y && scores.has(u));
          const sum = valid.reduce((t, u) => t + scores.get(u)!.cd, 0);
          return {
            valid: valid.length,
            sum,
            mean: valid.length ? sum / valid.length : null,
            example: scores.get(valid[0]) ?? null,
            status: valid.length ? "ok" : "no_valid",
          };
        });
    return {
      entropy,
      bands,
      fit,
      cd5,
      unknownNodes: eligibleIds.filter((w) => !w.year).length,
      unknownEdges: refs.filter((e) => selectedIds.has(e[0]) && selectedIds.has(e[1]) && !edgeYear(e)).length,
      addedNodes: year ? nodes.filter((u) => works[u].year === year).length : null,
      addedEdges: year ? edges.filter((e) => edgeYear(e) === year).length : null,
    };
  }
  const { entropy, bands, fit, cd5, addedNodes, addedEdges } = metrics(-1, ids, graph);
  const summary = {
    g,
    year,
    nodes: ids.length,
    edges: graph.length,
    addedNodes,
    addedEdges,
    partial: year === 2026,
    unknownNodes: eligible.filter((x) => !x.year).length,
    unknownEdges: refs.filter((e) => all.has(e[0]) && all.has(e[1]) && !edgeYear(e)).length,
    network: { entropy, bands, fit },
    bfs: sampleBfs(ids, links, g),
    cd5,
  };
  const layers = {} as Record<Layer, ReturnType<typeof buildLayer>>;
  function buildLayer(key: Layer) {
    const keys = labels[key],
      size = ids.map((u) => keys.filter((k) => works[u].tags.has(k)).length);
    const sets = keys.map((k) => new Set(ids.filter((u) => works[u].tags.has(k))));
    const sources = sets.map((set) => new Set(graph.filter(([, b]) => set.has(b)).map(([a]) => a)));
    const flows: Triple[] = [],
      gd: D[] = [],
      overlap: Triple[] = [];
    keys.forEach((u, i) =>
      keys.forEach((v, j) => {
        const weight = graph.filter(([a, b]) => sets[i].has(a) && sets[j].has(b)).length;
        if (weight) flows.push([u, v, weight]);
        if (i >= j) return;
        overlap.push([u, v, [...sets[i]].filter((x) => sets[j].has(x)).length]);
        const a = sources[i].size,
          b = sources[j].size,
          c = [...sources[i]].filter((x) => sources[j].has(x)).length;
        const status = !a || !b ? 1 : !c ? 2 : Math.min(a, b) === ids.length ? 3 : 0;
        gd.push([
          u,
          v,
          a,
          b,
          c,
          ids.length,
          status ? null : Math.log(Math.max(a, b) / c) / Math.log(ids.length / Math.min(a, b)),
          status,
        ]);
      }),
    );
    const subjects = keys.map((label, i) => {
      const nodes = [...sets[i]],
        edges = graph.filter(([a, b]) => sets[i].has(a) && sets[i].has(b));
      const input = flows.filter(([a, b]) => a !== b && b === label),
        output = flows.filter(([a, b]) => a !== b && a === label);
      return {
        label,
        id: label + 1,
        name: "示例学科" + names[i],
        nodes: nodes.length,
        edges: edges.length,
        inDegree: input.length,
        outDegree: output.length,
        inWeight: input.reduce((s, r) => s + r[2], 0),
        outWeight: output.reduce((s, r) => s + r[2], 0),
        within: edges.length,
        ...metrics(label, nodes, edges),
      };
    });
    return {
      subjects,
      flows,
      gd,
      overlap,
      classified: graph.filter(
        ([a, b]) => keys.some((k) => works[a].tags.has(k)) && keys.some((k) => works[b].tags.has(k)),
      ).length,
      covered: size.filter((x) => x > 0).length,
      multi: size.filter((x) => x > 1).length,
    };
  }
  for (const k of Object.keys(labels) as Layer[]) layers[k] = buildLayer(k);
  return { summary, layers };
}

const columns = (rows, keys) =>
  Object.fromEntries(keys.split(" ").map((key) => [key, rows.map((r) => r?.[key] ?? null)]));
const network = (rows, baseline, full) => ({
  ...columns(rows, "nodes edges addedNodes addedEdges"),
  pre1900Nodes: baseline.nodes,
  pre1900Edges: baseline.edges,
  unknownNodes: full.unknownNodes,
  unknownEdges: full.unknownEdges,
});
const typeName = (w) => w.type?.trim() || "";
export function sampleFiles() {
  const files = new Map();
  const index = {
    years,
    cohorts,
    layers: {},
    demo: true,
    types: [...new Set(works.map(typeName))],
    snapshot: "20261014",
    partial: 2026,
    groups: [0, 1, 2, 3].map((g) => ({
      g,
      includeXpac: g < 2,
      cleanTypes: !!(g % 2),
    })),
  };
  files.set("index.json", index);
  for (let g = 0; g < 4; g++) {
    const snapshots = years.map((y) => fixture(g, y)),
      full = fixture(g, 0),
      prior = fixture(g, 1899);
    const save = (file, data) => files.set(g + "/" + file + ".json", data);
    const saveMetrics = (label, rows, all) => {
      save(
        "entropy/" + label,
        columns(
          rows.map((r) => r.entropy),
          "H Hnorm nPositive volume status",
        ),
      );
      const fit = {};
      for (const dir of ["in", "out"]) {
        fit[dir] = columns(
          rows.map((r) => ({
            ...r.fit[dir],
            status: r.fit[dir] ? "ok" : "insufficient_tail",
          })),
          "alpha xmin nTail ks p B llr status",
        );
      }
      save("fit/" + label, fit);
      save("bands/" + label, { lower, in: rows.map((r) => r.bands.in), out: rows.map((r) => r.bands.out) });
      const selected = works.filter(
        (w) => selectedWork(g, w.xpac, w.type) && (label === -1 || w.tags.has(label)),
      );
      save(
        "types/" + label,
        Object.fromEntries(
          [...new Set(selected.map(typeName))].map((t) => [
            t,
            years.map((y) => selected.filter((w) => w.year && w.year <= y && typeName(w) === t).length),
          ]),
        ),
      );
      save("cd5/" + label, columns(all.cd5, "valid sum mean status example"));
    };
    save(
      "network",
      network(
        snapshots.map((s) => s.summary),
        prior.summary,
        full.summary,
      ),
    );
    save(
      "bfs",
      columns(
        snapshots.map((s) => ({ ...s.summary.bfs, status: "pilot" })),
        "reach reachSE mean meanSE strata status",
      ),
    );
    saveMetrics(
      -1,
      snapshots.map((s) => s.summary.network),
      full.summary,
    );
    for (const [layer, keys] of Object.entries(labels)) {
      const rows = snapshots.map((s) => s.layers[layer]);
      index.layers[layer] = full.layers[layer].subjects.map(({ label, id, name }) => ({ label, id, name }));
      save(layer + "/coverage", columns(rows, "covered multi classified"));
      keys.forEach((a, i) => {
        const series = rows.map((row) => row.subjects[i]),
          all = full.layers[layer].subjects[i];
        save("subject/" + a, {
          ...network(series, prior.layers[layer].subjects[i], all),
          ...columns(series, "inDegree outDegree inWeight outWeight within"),
        });
        saveMetrics(a, series, all);
        const pair = {};
        for (const b of keys.slice(i + 1)) {
          pair[b] = columns(
            rows.map((row) => {
              const [, , left, right, c, , distance, status] = row.gd.find(([u, v]) => a === u && b === v);
              const weight = (x, y) => row.flows.find(([u, v]) => x === u && y === v)?.[2] ?? 0;
              return {
                forward: weight(a, b),
                reverse: weight(b, a),
                overlap: row.overlap.find(([u, v]) => u === a && v === b)[2],
                a: left,
                b: right,
                c,
                distance,
                status,
              };
            }),
            "forward reverse overlap a b c distance status",
          );
        }
        if (Object.keys(pair).length) save("pair/" + a, pair);
      });
    }
  }
  return files;
}
