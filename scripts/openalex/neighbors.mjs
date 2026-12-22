// Generate one compact, on-demand row per discipline from the verified triangular
// matrices. Never fetch hundreds of pair shards just to inspect a single row.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

export function buildNeighbors(root, destination) {
  const read = (file) => JSON.parse(readFileSync(join(root, file), "utf8"));
  const { layers, years } = read("index.json");
  let files = 0, bytes = 0, max = 0;
  for (let g = 0; g < 4; g++) {
    const folder = join(destination, String(g));
    mkdirSync(folder, { recursive: true });
    for (const layer of Object.values(layers)) {
      const ids = layer.map((item) => item.label).sort((a, b) => a - b);
      const rows = new Map(ids.map((id) => [id, []]));
      for (const a of ids.slice(0, -1)) {
        const pairs = read(g + "/pair/" + a + ".json");
        for (const b of ids) {
          if (a >= b) continue;
          const { forward, reverse } = pairs[b];
          for (const counts of [forward, reverse]) {
            assert.equal(counts.length, years.length);
            assert(counts.every((n) => Number.isSafeInteger(n) && n >= 0));
          }
          // [other label, incoming citations, outgoing citations]
          rows.get(a).push([b, reverse, forward]);
          rows.get(b).push([a, forward, reverse]);
        }
      }
      for (const [id, row] of rows) {
        const subject = read(g + "/subject/" + id + ".json");
        for (const [field, column] of [["inDegree", 1], ["outDegree", 2]]) {
          const counts = years.map(() => 0);
          for (const item of row) {
            item[column].forEach((n, i) => { if (n > 0) counts[i]++; });
          }
          assert.deepEqual(counts, subject[field], "Degree mismatch: " + [g, id, field].join("/"));
        }
        const data = gzipSync(JSON.stringify({ g, id, row }), { level: 3 });
        writeFileSync(join(folder, id + ".bin"), data, { flag: "w" });
        bytes += data.length;
        max = Math.max(max, data.length);
        files++;
      }
    }
  }
  console.log("Verified neighbor rows:", files, "bytes:", bytes, "largest:", max);
}
