import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import katex from "katex";
import {
  checkBfs,
  checkCd,
  checkIndex,
  checkNetwork,
  checkPair,
  cohorts,
  coverageSchema,
  cdSchema,
  gdValue,
  group,
  networkSchema,
  pairSchema,
  subjectSchema,
  years,
} from "../src/data/v2";
import { methods } from "../src/data/v2Methods";
import { charts, curves, points } from "../src/data/v2Charts";
import { loadJson } from "../src/data";

vi.mock("../src/data", () => ({ loadJson: vi.fn() }));
const seq = <T>(v: T) => years.map(() => v);
const network = () => ({
  nodes: years.map((_, i) => 10 + i),
  edges: seq(3),
  addedNodes: seq(1),
  addedEdges: seq(0),
  unknownNodes: 1,
  unknownEdges: 0,
  pre1900Nodes: 9,
  pre1900Edges: 3,
});
describe("V2 annual series", () => {
  it("has only annual and cohort axes, and fixes XPAC/type flag order", () => {
    expect([group(true, false), group(true, true), group(false, false), group(false, true)]).toEqual([
      0, 1, 2, 3,
    ]);
    expect(years).toHaveLength(127);
    expect(cohorts).toHaveLength(121);
    expect(cohorts.at(-1)).toBe(2020);
    expect(
      networkSchema.safeParse({
        ...network(),
        nodes: [...network().nodes, 999],
      }).success,
    ).toBe(false);
    expect(
      cdSchema.safeParse({
        valid: seq(1),
        sum: seq(1),
        mean: seq(1),
        example: seq(null),
        status: seq("ok"),
      }).success,
    ).toBe(false);
    expect(charts).toHaveLength(20);
    expect(Object.keys(methods).sort()).toEqual(charts.map((c) => c.id).sort());
    for (const c of charts) {
      const m = methods[c.id];
      for (const text of [c.meaning, c.unit, c.symbols, c.limit, m.denominator, m.missing, m.example])
        expect(text.trim()).toBeTruthy();
      for (const formula of [c.formula, m.calculation, ...(m.equations ?? [])]) {
        const html = katex.renderToString(formula, { throwOnError: true });
        expect(html).toContain("katex-mathml");
        expect(html).toContain("katex-html");
        expect(formula).not.toContain("\\\\");
      }
    }
  });
  it("rejects using the 1900 cumulative stock as the increment", () => {
    const row = networkSchema.parse(network());
    checkNetwork(row);
    row.addedNodes[0] = 10;
    expect(() => checkNetwork(row)).toThrow("1900");
    row.pre1900Nodes = null;
    expect(() => checkNetwork(row)).toThrow("1899");
    row.addedNodes[0] = null;
    checkNetwork(row);
  });
  it("keeps zero and missing values distinct and never reads fallback values", async () => {
    const values = years.map((_, i) => (i === 0 ? null : 0));
    vi.mocked(loadJson).mockResolvedValueOnce({
      addedNodes: values,
      pre1900Nodes: null,
    });
    const result = await points(3, { file: "network", name: "新增", key: "addedNodes" }, network());
    expect(result.notes[0]).toContain("1899");
    expect(result.values.slice(0, 2)).toEqual([null, 0]);
    expect(loadJson).toHaveBeenCalledWith("/v2-demo/3/network.json");
  });
  it("allocates directions and GD statuses without swapping source and target", () => {
    const [a, b] = [
      { label: 19, id: 1, name: "X" },
      { label: 21, id: 2, name: "Y" },
    ];
    const def = charts.find((c) => c.id === "flows")!;
    const [f, r] = curves(def, "c1", [a, b], a, b);
    expect(f).toEqual({
      name: "X → Y",
      file: "pair/19",
      prefix: "21",
      key: "forward",
    });
    expect(r.name).toBe("Y → X");
    expect(r.key).toBe("reverse");
    const [back, forth] = curves(def, "c1", [a, b], b, a);
    expect(back).toEqual(r);
    expect(forth).toEqual(f);
    const [distance] = curves(charts.find((c) => c.id === "gd")!, "c1", [a, b], b, a);
    expect(distance).toEqual({
      file: "pair/19",
      prefix: "21",
      key: "distance",
      swapped: true,
      name: "Y ↔ X",
    });
    expect(gdValue(0, 2, 0, 10).status).toBe(1);
    expect(gdValue(2, 2, 0, 10).status).toBe(2);
    expect(gdValue(2, 2, 2, 2).status).toBe(3);
    expect(gdValue(4, 4, 1, 9).distance).toBeGreaterThan(1);
  });
  it("reads a degree bin by direction and retains a true zero for omitted types", async () => {
    const { lower } = await import("../src/data/v2Bands");
    const rows = years.map((_, i) => lower.map((_, j) => i + j));
    vi.mocked(loadJson).mockResolvedValueOnce({ lower, in: rows, out: rows.slice().reverse() });
    const curve = { file: "bands/0", key: "out.2", name: "出度 2–4" };
    const pointsOut = await points(1, curve, network());
    expect(pointsOut.values[0]).toBe(128);
    expect(pointsOut.values.at(-1)).toBe(2);
    vi.mocked(loadJson).mockResolvedValueOnce({});
    const absent = await points(1, { file: "types/0", key: "dataset", name: "dataset" }, network());
    expect(absent.values).toEqual(seq(0));
  });
  it("explains reversed GD counts in visible reference order", async () => {
    vi.mocked(loadJson).mockResolvedValueOnce({
      "20": { a: seq(2), b: seq(3), c: seq(1), distance: seq(0.5), status: seq(0) },
    });
    const data = await points(
      0,
      { name: "Y ↔ X", file: "pair/19", prefix: "20", key: "distance", swapped: true },
      network(),
    );
    expect(data.notes[0]).toContain("a 3 · b 2 · c 1 · N 10");
  });
  it("uses year-specific BFS weights, preserving absent errors", async () => {
    const bfs = {
      reach: seq(0.1),
      mean: seq(2),
      meanSE: seq(null),
      reachSE: seq(null),
      status: seq("pilot"),
      strata: years.map((_, i) => [{ stratum: 1, population: 10 + i, sample: 2, weight: (10 + i) / 2 }]),
    };
    checkBfs(bfs, network());
    vi.mocked(loadJson).mockResolvedValueOnce(bfs);
    const result = await points(0, { file: "bfs", name: "可达", key: "reach" }, network());
    expect(result.notes[0]).toContain("权重 5");
    expect(result.notes[1]).toContain("权重 5.5");
    expect(result.notes[1]).toContain("标准误 缺测");
    bfs.strata[1][0].weight = 5;
    expect(() => checkBfs(bfs, network())).toThrow("BFS");
  });
});

// Explicit opt-in, local reads only. Never put staging files in public/.
const audit = process.env.OPENALEX_V2_AUDIT;
it.runIf(!!audit)("isolated first delivery passes the same loaders and validators", async () => {
  const read = (file: string) => JSON.parse(readFileSync(join(audit!, file + ".json"), "utf8"));
  const index = checkIndex(read("index"));
  const n = networkSchema.parse(read("0/network"));
  checkNetwork(n);
  expect([n.pre1900Nodes, n.addedNodes[0], n.nodes[0], n.pre1900Edges, n.addedEdges[0], n.edges[0]]).toEqual([
    2089851, 190996, 2280847, 94820, 9041, 103861,
  ]);
  const cov = coverageSchema.parse(read("0/c0/coverage"));
  const [a, b] = [0, 1].map((i) => subjectSchema.parse(read("0/subject/" + i)));
  checkNetwork(a);
  checkNetwork(b);
  const p = pairSchema.parse(read("0/pair/0")["1"]);
  checkPair(p, n, a, b);
  checkCd(cdSchema.parse(read("0/cd5/-1")));
  expect(p.forward).not.toEqual(p.reverse);
  vi.mocked(loadJson).mockImplementation(async (file) => read(file.slice("/v2-demo/".length, -5)));
  for (const id of ["works", "links", "added", "coverage", "population", "flows", "gd", "cd"]) {
    const spec = charts.find((c) => c.id === id)!;
    const labels = index.layers.c0;
    const list = curves(spec, "c0", labels, id === "cd" ? undefined : labels[0], labels[1]);
    for (const entry of list) {
      const result = await points(0, entry, n);
      expect(result.values.length).toBe(id === "cd" ? 121 : 127);
      if (id === "coverage")
        expect(result.values[0]).toBe(entry.key === "covered" ? cov.covered[0] : cov.multi[0]);
      if (id === "gd") expect(result.values).toEqual(p.distance);
      if (id === "flows") expect(result.values).toEqual(entry.key === "forward" ? p.forward : p.reverse);
    }
  }
});
