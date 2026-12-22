import { describe, expect, it } from "vitest";
import { coverage, defaults, degreeTicks, neighbors, overlaps } from "../src/atlas/degree";
import type { Label } from "../src/data/v2";

describe("Discipline neighbors", () => {
  it("keeps the domain and integer ticks independent of the visible subjects", () => {
    for (const max of [18, 283, 25, 251]) {
      const ticks = degreeTicks(max);
      expect(ticks[0]).toBe(0);
      expect(ticks.at(-1)).toBe(max);
      expect(ticks.every(Number.isInteger)).toBe(true);
      expect(ticks.every((v, i) => i === 0 || v > ticks[i - 1])).toBe(true);
    }
  });
  it("distinguishes a tie this year, identical paths, zero, missing and near-full coverage", () => {
    const a = { values: [0, 2] };
    const b = { values: [1, 2] };
    const c = { values: [0, null] };
    expect(overlaps([a, b, c], 1)).toEqual({ year: 2, full: 1 });
    expect(overlaps([a, a, b], 1)).toEqual({ year: 3, full: 2 });
    expect(overlaps([c, c], 1)).toEqual({ year: 0, full: 0 });
    expect(coverage(null, 283)).toBe("—");
    expect(coverage(0, 283)).toBe("0%");
    expect(coverage(282, 283)).toBe("99.6%");
    expect(coverage(18, 18)).toBe("100%");
  });
  it("counts a positive partner once and switches years and direction", () => {
    expect(neighbors([[2, [0, 100], [1, 0]], [5, [1, 1], [1, 1]]], true, 1))
      .toEqual([{ label: 2, count: 100 }, { label: 5, count: 1 }]);
    expect(neighbors([[2, [0, 100], [1, 0]]], false, 1)).toEqual([]);
    expect(neighbors([[2, [0, 100], [1, 0]]], false, 0)).toEqual([{ label: 2, count: 1 }]);
  });
  it("resolves default references by stable IDs even with a different list order", () => {
    const list: Label[] = [121332964, 41008148, 33923547].map((id, label) => ({ id, label, name: String(id) }));
    expect(defaults(list, "c0", "gd")).toEqual({ ref: 0, subjects: [1, 2, 0] });
    expect(defaults(list, "c0", "flows").ref).toBe(1);
    expect(defaults(list, "c1", "gd").subjects).toEqual([0, 1, 2]);
  });
});
