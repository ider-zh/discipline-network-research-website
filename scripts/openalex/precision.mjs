// Reproduce the original numeric columns needed by the Atlas reader.
// The remaining plotted values already round-trip exactly in rc2d8.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const dir = "public/data/openalex/precision-rc2";
const sha = (x) => createHash("sha256").update(x).digest("hex");
const [, , source, display] = process.argv;
const hash = "c49e3509f9392aad6334cdb9cbd11cf1ee6b09679573b49dee517e97727a4149";
const fingerprint = "bf6efef3cf7cc9b85d40bb94456a859c4c1fb7f5233718e68270db5c2aedea1e";
if (!source) {
  const bytes = readFileSync(join(dir, "manifest.json"));
  assert.equal(sha(bytes), fingerprint);
  const files = JSON.parse(bytes);
  for (const [k, v] of Object.entries(files)) assert.equal(sha(readFileSync(join(dir, k))), v, k);
  console.log("Verified precision files:", Object.keys(files).length);
} else {
  const bytes = readFileSync(join(source, "checksums.json"));
  assert.equal(sha(bytes), hash);
  const inventory = JSON.parse(bytes);
  const manifest = {};
  mkdirSync(dir);
  for (let g = 0; g < 4; g++) {
    const save = (name, body) => {
      const path = g + "-" + name + ".json",
        json = JSON.stringify(body);
      manifest[path] = sha(json);
      writeFileSync(join(dir, path), json, { flag: "wx" });
    };
    function extract(file, keys, digits) {
      const k = g + "/" + file + ".json";
      const content = readFileSync(join(source, "web", k));
      assert.deepEqual(inventory.files[k], [content.length, sha(content)]);
      const full = JSON.parse(content),
        web = JSON.parse(readFileSync(join(display, k)));
      return Object.fromEntries(
        keys.map((key) => {
          const path = key.split(".");
          const col = path.reduce((row, p) => row[p], full);
          const rounded = path.reduce((row, p) => row[p], web);
          assert.equal(col.length, 127);
          assert.deepEqual(
            col.map((x) => (x == null ? null : Number(x.toPrecision(digits)))),
            rounded,
            k + key,
          );
          return [key, col];
        }),
      );
    }
    save("bfs", extract("bfs", ["reach", "mean", "reachSE", "meanSE"], 8));
    for (const [name, fields] of [
      ["entropy", ["Hnorm"]],
      ["fit", ["in.alpha", "out.alpha"]],
    ]) {
      for (let batch = 0; batch < 37; batch++) {
        const values = {};
        for (let n = batch * 16 - 1; n < Math.min(581, batch * 16 + 15); n++)
          values[n] = extract(name + "/" + n, fields, 10);
        save(name + "-" + batch, values);
      }
    }
  }
  const json = JSON.stringify(manifest);
  writeFileSync(join(dir, "manifest.json"), json);
  console.log(sha(json));
}
