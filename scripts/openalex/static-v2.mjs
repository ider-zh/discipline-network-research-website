// Repack only the reviewed display JSON. The build consumes these files offline.
import { buildNeighbors } from "./neighbors.mjs";
import { createHash } from "node:crypto";
import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, existsSync, lstatSync } from "node:fs";
import { dirname, join } from "node:path";
import assert from "node:assert/strict";

const version = "20261014-v2-rc2d8";
const packs = join("datasets", "openalex", version);
const count = 16313;
const fingerprint = "8e0fdcfefd0ad9b236ca000cc1fd15dd1394631fe05481669db8de66a97c6909";
const sha = data => createHash("sha256").update(data).digest("hex");
const cap = 40 * 1024 * 1024;
const limit = 24 * 1024 * 1024;
const allowed = /^(?:index|[0-3]\/(?:network|bfs|(?:c[01]|f|s)\/coverage|(?:subject|pair|types|bands|fit|entropy|cd5)\/-?\d+))\.json$/;
const packName = /^(?:index|[0-3]\/(?:network|bfs|c0|c1|f|s|subject|pair|types|bands|fit|entropy|cd5))-[0-9]{3}\.br$/;

function pack(source) {
  const inventory = readFileSync(join(source, "checksums.json"));
  assert.equal(sha(inventory), fingerprint, "Unreviewed display input");
  const input = JSON.parse(inventory);
  assert(input.complete && input.version === version && Object.keys(input.files).length === count);
  assert(!existsSync(packs), "Generate into a new version directory");
  const parts = [];
  const catalog = createHash("sha256");
  let current = "", index = 0, length = 0, entries = [];
  function flush() {
    if (!entries.length) return;
    const name = current + "-" + String(index++).padStart(3, "0") + ".br";
    assert(packName.test(name));
    const bytes = brotliCompressSync(Buffer.concat(entries), {
      params: { [constants.BROTLI_PARAM_QUALITY]: 5 },
    });
    assert(bytes.length <= limit);
    parts.push({ name, files: entries.length / 2, bytes: bytes.length, sha256: sha(bytes) });
    const path = join(packs, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, bytes, { flag: "wx" });
    console.log(name, bytes.length);
    entries = [];
    length = 0;
  }
  for (const file of Object.keys(input.files).sort()) {
    assert(allowed.test(file));
    const bytes = readFileSync(join(source, file));
    assert.deepEqual(input.files[file], [bytes.length, sha(bytes)]);
    const head = Buffer.from(file + " " + bytes.length + "\n");
    const group = file.split("/").slice(0, 2).join("/").replace(".json", "");
    if (group !== current || length + head.length + bytes.length > cap) flush();
    if (group !== current) index = 0;
    current = group;
    entries.push(head, bytes);
    length += head.length + bytes.length;
    catalog.update(head).update(bytes);
  }
  flush();
  const output = { version, files: count, source: fingerprint, sha256: catalog.digest("hex"), parts };
  writeFileSync(join(packs, "manifest.json"), JSON.stringify(output, null, 2) + "\n", { flag: "wx" });
  console.log(output.sha256, parts.length, parts.reduce((n, p) => n + p.bytes, 0));
}

function unpack(out, dryRun) {
  const manifest = JSON.parse(readFileSync(join(packs, "manifest.json")));
  assert.equal(manifest.source, fingerprint);
  assert.equal(manifest.sha256, "86ceb86ec9a736b687905cbec5fb09352b215c16206e90b7aa64f46c6f282ffa");
  assert.equal(manifest.version, version);
  assert.equal(manifest.files, count);
  const digest = createHash("sha256");
  let previous = "", total = 0, bytes = 0;
  const made = new Set();
  for (const part of manifest.parts) {
    assert(packName.test(part.name) && part.bytes <= limit);
    const src = join(packs, part.name);
    assert.equal(statSync(src).size, part.bytes);
    const brotli = readFileSync(src);
    assert.equal(sha(brotli), part.sha256, "Corrupt V2 file " + part.name);
    const raw = brotliDecompressSync(brotli, { maxOutputLength: cap });
    digest.update(raw);
    let pos = 0;
    for (let i = 0; i < part.files; i++) {
      const end = raw.indexOf(10, pos);
      assert(end > pos && end - pos < 100);
      const [file, size] = raw.toString("utf8", pos, end).split(" ");
      assert(allowed.test(file) && file > previous, "Invalid path or duplicate");
      assert(/^\d+$/.test(size) && +size > 0 && +size <= limit);
      pos = end + 1;
      assert(pos + +size <= raw.length);
      const data = raw.subarray(pos, pos + +size);
      previous = file;
      if (!dryRun) {
        const target = join(out, file);
        if (!made.has(dirname(target))) {
          mkdirSync(dirname(target), { recursive: true });
          assert(!lstatSync(dirname(target)).isSymbolicLink());
          made.add(dirname(target));
        }
        writeFileSync(target, data, { flag: "wx" });
      }
      pos += +size;
      bytes += +size;
      total++;
    }
    assert.equal(pos, raw.length);
  }
  assert.equal(total, count);
  assert.equal(digest.digest("hex"), manifest.sha256);
  console.log(version, total, "JSON files,", bytes, "bytes verified");
  return manifest;
}

const [command, arg] = process.argv.slice(2);
if (command === "pack") pack(arg);
else if (command === "verify") unpack("", true);
else if (command === "build" || command === "dev") {
  const build = command === "build";
  const base = build ? "dist" : ".openalex-cache";
  const out = join(base, "data", "openalex", version);
  if (!build && existsSync(join(out, ".complete"))) {
    assert.equal(readFileSync(join(out, ".complete"), "utf8"), sha(readFileSync(join(packs, "manifest.json"))));
  } else {
    assert(!existsSync(out), "Expected a fresh V2 output folder: " + out);
    const manifest = unpack(out, false);
    writeFileSync(join(out, "version.json"), JSON.stringify({
      version, snapshot: "20261014", complete: true, files: count, sha256: manifest.sha256,
    }), { flag: "wx" });
    if (!build) writeFileSync(join(out, ".complete"), sha(readFileSync(join(packs, "manifest.json"))));
  }
  const neighbors = join(base, "data", "openalex", "neighbors-" + version);
  if (build || !existsSync(join(neighbors, ".complete"))) {
    buildNeighbors(out, neighbors);
    if (!build) writeFileSync(join(neighbors, ".complete"), version);
  }
  if (build) {
    let n = 0, largest = 0;
    for (const entry of readdirSync(base, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue;
      n++;
      largest = Math.max(largest, statSync(join(entry.parentPath, entry.name)).size);
    }
    assert(n <= 20000 && largest <= 25 * 1024 * 1024, "Pages budget exceeded");
    console.log("Site files:", n, "max bytes:", largest);
  }
} else throw Error("Use pack <display directory>, verify, dev or build");
