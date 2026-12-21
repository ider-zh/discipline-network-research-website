import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { chartCatalog } from "../src/catalog";
import { subjectFileName } from "../src/data";
import { operatorUrl, type Operator } from "../src/data/openAlexEntropy";
import {
  availableSubjects, directions, growthLabels, growthUrl, nodeCount, sizeUrl, validKey,
  type Direction, type Growth, type GrowthKey, type HistorySeries,
} from "../src/data/openAlexHistory";

const read = <T>(path: string): T => JSON.parse(readFileSync("public" + path, "utf8"));
const digest = (path: string) => createHash("sha256")
  .update(readFileSync(path, "utf8").replaceAll("\r\n", "\n")).digest("hex");

describe("historical OpenAlex data separation", () => {
  it("checks pinned historical sources and current exports against their manifests", () => {
    const manifest = read<{ datasets: { file: string; sha256: string }[] }>("/data/manifest.json");
    const files = manifest.datasets.filter(d => d.file.startsWith("data/openalex-"));
    expect(files).toHaveLength(64);
    for (const { file, sha256 } of files) expect(digest("public/" + file), file).toEqual(sha256);
    const latest = JSON.parse(readFileSync("docs/openalex-operator-manifest.json", "utf8"));
    for (const [file, hash] of Object.entries(latest.exports)) {
      expect(digest("public/data/openalex/20261014-v1/" + file), file).toEqual(hash);
    }
  });

  it("preserves all six growth series including original first-year increments", () => {
    const original = read<Record<GrowthKey, { x: string[]; y: number[]; title: string }>>("/data/openalex-node-edge.json");
    const growth = read<Growth>(growthUrl);
    expect(Object.keys(growth).sort()).toEqual(Object.keys(original).sort());
    for (const key of Object.keys(growthLabels) as GrowthKey[]) {
      expect(growth[key]).toEqual({
        years: original[key].x.map(Number), values: original[key].y, title: original[key].title,
      });
    }
    expect(growth.fos.years[0]).toBe(1901);
    expect(growth.fos_dx.values[0]).toBe(331);
  });

  for (const direction of Object.keys(directions) as Direction[]) {
    it("matches every operator point and direction-specific size for " + direction, () => {
      const years = Array.from({ length: 123 }, (_, i) => i + 1900);
      const sizes = read<HistorySeries>(sizeUrl(direction));
      expect(sizes.years).toEqual(years);
      for (const op of ["structure", "normalized", "degree"] as Operator[]) {
        const path = operatorUrl(op, direction);
        expect(path).toContain("/operators/");
        const data = read<HistorySeries>(path);
        expect(data.years).toEqual(years);
        const folder = "/data/openalex-entropy/" + (op === "degree" ? "degreeEntropy/" : "structEntropy/");
        const names = Object.keys(data.series);
        expect(names.map(subjectFileName).sort()).toEqual(readdirSync("public" + folder).sort());
        expect(names).toHaveLength(op === "degree" ? 38 : 25);
        if (op !== "degree") expect(Object.keys(sizes.series)).toEqual(names);
        for (const name of names) {
          const original = read<Record<string, number[]>>(folder + subjectFileName(name));
          expect(data.series[name]).toEqual(original[direction + (op === "normalized" ? "SE" : "E")]);
          if (op !== "degree") expect(sizes.series[name]).toEqual(original[direction + "Length"]);
        }
      }
      expect(nodeCount(sizes, "Machine learning", 2022)).toBeUndefined();
      expect(nodeCount(sizes, "Mathematics", 2023)).toBeUndefined();
    });
  }

  it("keeps the foundations listing unique and preserves the external research links", () => {
    const paths = chartCatalog.map(x => x.path);
    expect(paths).not.toContain("/charts/openalex-node-edge");
    expect(paths).toContain("/charts/openalex-foundations");
    expect(paths).toContain("/charts/openalex-entropy");
    const notes = read<{ markdown: string }>("/data/notes/home.json").markdown;
    for (const link of ["reference-stats", "subject-google-distance-2022", "power-law-2022?tab=a", "power-law-2022?tab=b"]) {
      expect(notes).toContain("https://wiki.nikepai.com/v2/demo/openalex/" + link);
    }
    expect(notes).toContain("/charts/openalex-node-edge");
    expect(availableSubjects(["Mathematics", "Machine learning"], ["Mathematics"])).toEqual(["Mathematics"]);
    expect(validKey("__proto__", directions, "In")).toBe("In");
  });
});