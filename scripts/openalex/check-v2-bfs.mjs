// Independent local verification of the separately supplied BFS archive.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ensure, checkBfs, networkSchema, years, groupIds } from "../../src/data/v2.ts";
const [root, directory, flag] = process.argv.slice(2);
const interim = flag === "--interim";
ensure(root && directory && (!flag || interim), "Supply web and path-web [--interim]");
const read = (dir, g, file) => JSON.parse(readFileSync(join(dir, String(g), file + ".json"), "utf8"));
const same = (actual, expected) =>
  actual === expected ||
  (Number.isFinite(actual) &&
    Number.isFinite(expected) &&
    Math.abs(actual - expected) <= 1e-8 * Math.abs(expected));
for (const g of groupIds) {
  const net = networkSchema.parse(read(root, g, "network"));
  const b = read(directory, g, interim ? "bfs_interim" : "bfs");
  checkBfs(b, net);
  for (const k of ["direct", "sources", "exploratory", "unreachable", "zeroVarianceWarning"])
    ensure(b[k].length === 127, "年度列缺项 " + k);
  let warnings = 0,
    low = 0;
  const samples = new Set();
  years.forEach((year, i) => {
    const n = net.nodes[i],
      rows = b.strata[i],
      name = g + " / " + year;
    const total = (fn) => rows.reduce((s, h) => s + fn(h), 0);
    const reached = total((h) => h.population * h.meanReached);
    const distance = total((h) => h.population * h.meanDistanceSum);
    ensure(
      same(b.direct[i], net.edges[i] / (n * (n - 1))) &&
        same(b.reach[i], reached / (n * (n - 1))) &&
        same(b.unreachable[i], 1 - b.reach[i]) &&
        same(b.mean[i], reached ? distance / reached : null),
      "分层估计错误 " + name,
    );
    const warning = rows.some((h) => h.sample > 0 && h.sample < h.population && h.reachVar === 0);
    ensure(warning === b.zeroVarianceWarning[i] && b.exploratory[i] === true, "警告标记不一致 " + name);
    if (warning) warnings++;
    if (rows.some((h) => h.stratum && h.sample < Math.min(h.population, 16))) low++;
    samples.add(total((h) => h.sample));
    ensure(total((h) => h.sample) === b.sources[i], "抽样量不一致 " + name);
    for (const k of ["reach", "mean"]) {
      const field = k + "Var";
      const defined = rows.every((h) => Number.isFinite(h[field]) && h[field] >= 0);
      const se = defined ? Math.sqrt(total((h) => h[field])) : null;
      ensure(same(b[k + "SE"][i], se), "标准误错误 " + name + " " + k);
    }
  });
  console.log({ g, interim, warnings, low, samples: [...samples] });
}
