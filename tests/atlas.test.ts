import { describe, expect, it } from "vitest";
import { chartCatalog } from "../src/catalog";
import { directory, languages, metrics, search, topics } from "../src/atlas/catalog";
import { legacyCharts } from "../src/atlas/legacy";
import { formatted, percent, rank, style } from "../src/atlas/series";

describe("Atlas", () => {
  it("covers the original catalogue once, with complete cross-links", () => {
    const paths = [...legacyCharts.map((x) => x.path), "/charts/openalex-v2"];
    expect(paths.sort()).toEqual(chartCatalog.map((c) => c.path).sort());
    expect(new Set(metrics.map((m) => m.id)).size).toBe(20);
    for (const m of metrics) {
      expect(m.spec.id).toBe(m.id);
      expect(m.spec.formula).toBeTruthy();
      for (const id of m.related) expect(metrics.some((v) => v.id === id)).toBe(true);
    }
    for (const lang of languages) {
      const rows = directory(lang);
      expect(new Set(rows.map((x) => x.path)).size).toBe(62);
      for (const row of rows) {
        expect(row.name && row.note).toBeTruthy();
        expect(topics).toContain(row.topic);
      }
      expect(search(lang, "ＧＤ").map((x) => x.id)).toEqual(["gd"]);
      expect(search(lang, "CD-5").map((x) => x.id)).toEqual(["cd"]);
      expect(search(lang, "入向距离")[0].path).toBe("/" + lang + "/charts/openalex/gd");
      expect(search(lang, "", "openalex", "distance").map((x) => x.id)).toContain("gd");
    }
  });
  it("keeps IDs and exact competition ranks independent of presentation", () => {
    const data = [
      { n: 0, x: null },
      { n: 2, x: 3 },
      { n: 4, x: 2 },
      { n: 1, x: 3 },
      { n: 5, x: 8 },
    ];
    expect(rank(data, [5]).map((x) => [x.n, x.place])).toEqual([
      [1, 1],
      [2, 1],
      [4, 3],
      [0, null],
      [5, null],
    ]);
    expect(new Set(Array.from({ length: 19 }, (_, n) => JSON.stringify(style(n)))).size).toBe(19);
    const medicine = [0.9545049332348587, 0.9547983854784428];
    const chemistry = [0.9544556215808038, 0.9548353212588728];
    expect(
      medicine.map(
        (x, j) =>
          rank(
            [
              { n: 5, x },
              { n: 16, x: chemistry[j] },
            ],
            [],
          )[0].n,
      ),
    ).toEqual([5, 16]);
    expect(formatted([0.9402448104120222, 0.9402338799393326, 415907479, null])).toEqual([
      "0.94024",
      "0.94023",
      "415,907,479",
      "—",
    ]);
    expect(percent(0.0123)).toBe(1.23);
    expect(percent(null)).toBeNull();
  });
});
