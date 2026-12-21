// Invoked by the isolated builder after full-precision validation. No source archive is modified.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { gzip, brotliCompress, constants } from "node:zlib";
import assert from "node:assert/strict";
import { precisionPlan, displayBytes } from "./v2-display.mjs";
const sha = (b) => createHash("sha256").update(b).digest("hex");
const gz = promisify(gzip),
  br = promisify(brotliCompress);
async function sizes(bytes, stats) {
  const [a, b] = await Promise.all([
    gz(bytes, { level: 6 }),
    br(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }),
  ]);
  stats.bytes += bytes.length;
  stats.gzip += a.length;
  stats.brotli += b.length;
}
export async function emitWeb(web, root, source, manifest, measure = false) {
  assert(!existsSync(root));
  const fields = precisionPlan(web, source.complete);
  const inventory = {};
  const raw = { bytes: 0, gzip: 0, brotli: 0 },
    display = { bytes: 0, gzip: 0, brotli: 0 };
  const entries = Object.entries(source.files);
  for (let i = 0; i < entries.length; i += 4) {
    await Promise.all(
      entries.slice(i, i + 4).map(async ([file, [size, digest]]) => {
        assert(
          /^(?:index|[0-3]\/(?:network|bfs|(?:c[01]|f|s)\/coverage|(?:subject|pair|types|bands|fit|entropy|cd5)\/-?\d+))\.json$/.test(
            file,
          ) &&
            (source.complete || !file.endsWith("bfs.json")),
        );
        const original = readFileSync(join(web, file));
        assert(original.length === size && sha(original) === digest, "分片指纹错误 " + file);
        const bytes = displayBytes(original, file, fields);
        inventory[file] = [bytes.length, sha(bytes)];
        const path = join(root, file);
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, bytes, { flag: "wx" });
        if (measure) await Promise.all([sizes(original, raw), sizes(bytes, display)]);
      }),
    );
    if (i % 2000 === 0) console.log("display", i);
  }
  for (const f of Object.values(fields)) {
    assert(f.display.count === f.p8.count && f.display.nonzeroToZero === 0);
  }
  const precision = {
    baseDigits: 8,
    integer: "exact decimal",
    nulls: "preserved",
    rounding: "Number(x.toPrecision(digits))",
    rank: "adjacent unique values, sorted per series and per group/layer/year, p=8..17",
    fields,
    ...(measure ? { raw, display } : {}),
  };
  const body = JSON.stringify({ ...manifest, complete: source.complete, files: inventory });
  const policy = JSON.stringify(precision);
  const version = {
    ...manifest,
    complete: source.complete,
    files: entries.length,
    sha256: sha(body),
    precisionSha256: sha(policy),
    sourceSha256: sha(JSON.stringify(source)),
  };
  for (const [file, content] of [
    ["checksums.json", body],
    ["precision.json", policy],
    ["version.json", JSON.stringify(version)],
  ])
    writeFileSync(join(root, file), content, { flag: "wx" });
  return version;
}
