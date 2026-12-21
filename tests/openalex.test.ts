import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { base, layers, partners, type Network, type Summary, type Distribution, type Layer } from "../src/data/openAlex";

const read = <T>(file: string): T => JSON.parse(readFileSync("public" + base + file + ".json", "utf8"));
const summary = read<Summary>("summary");
const stats = summary.stats;

describe("OpenAlex 20261014", () => {
  it("reconciles references and degree populations including isolates", () => {
    expect(stats.internal + stats.missing + stats.invalid).toBe(stats.raw);
    expect(stats.edges + stats.self + stats.repeated).toBe(stats.internal);
    const hist = read<Distribution>("degree");
    for (const rows of Object.values(hist)) {
      expect(rows.reduce((n, [, count]) => n + count, 0)).toBe(stats.nodes);
    }
    expect(hist.total[0]).toEqual([0, stats.isolated]);
    expect(hist.raw_total[0]).toEqual([0, stats.rawIsolated]);
  });

  for (const key of Object.keys(layers) as Layer[]) {
    it("balances incoming and outgoing weights for " + key, () => {
      const meta = summary.layers[key];
      const network = read<Network>(key);
      expect(network.rows).toHaveLength(meta.labels);
      expect(meta.covered).toBeLessThanOrEqual(stats.nodes);
      const sums = network.rows.reduce((totals, row) =>
        totals.map((n, i) => n + Number(row[i + 2])), Array(6).fill(0));
      expect(sums).toEqual([meta.assignments, meta.pairs, meta.pairs, meta.weight, meta.weight, meta.within]);
      const weights = network.flows.reduce(([ext, int], [a, b, w]) =>
        a === b ? [ext, int + w] : [ext + w, int], [0, 0]);
      expect(weights).toEqual([meta.weight, meta.within]);
      const row = network.rows[0];
      expect(partners(network, row[0], true).reduce((n, p) => n + p.weight, 0)).toBe(row[5]);
      expect(partners(network, row[0], false).reduce((n, p) => n + p.weight, 0)).toBe(row[6]);
    });
  }

  it("checks cumulative snapshots and historical increments after the initial year", () => {
    const years = read<number[][]>("annual");
    expect(years.at(-1)![1] + summary.quality.year_missing).toBe(stats.nodes);
    expect(years.every(([year, n, e, active], i) =>
      active <= n && e <= stats.edges && (!i || years[i-1][0] < year && years[i-1][1] <= n && years[i-1][2] <= e))).toBe(true);
    const old = JSON.parse(readFileSync("public/data/openalex-node-edge.json", "utf8"));
    for (const key of ["node", "edge", "fos"]) {
      const y = old[key].y as number[];
      expect(y.slice(1).map((n, i) => n - y[i])).toEqual(old[key + "_dx"].y.slice(1));
    }
  });
});
