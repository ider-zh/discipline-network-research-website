import type { Label, Layer, Values } from "./v2";
import { lower, binTitle } from "./v2Bands";
import { loadJson } from "../data";

export const auditMode = import.meta.env.MODE === "v2-audit";
export const demoMode = import.meta.env.MODE === "v2-preview" || import.meta.env.MODE === "test";
export const liveMode = !demoMode && !auditMode;
export const finalBfs = liveMode || (auditMode && import.meta.env.VITE_V2_BFS === "1");
export const interim = auditMode && import.meta.env.VITE_V2_BFS === "interim";
const version = import.meta.env.VITE_V2_AUDIT_VERSION;
export const root = auditMode
  ? version && /^20261014-v2-[a-z0-9]+$/.test(version)
    ? "/data/openalex/" + version + "/"
    : "/v2-audit/"
  : demoMode ? "/v2-demo/" : "/data/openalex/20261014-v2-rc2d8/";
// Bound memory when browsing the large triangular pair shards in a local audit.
const recentPairs = new Map<string, Promise<Raw>>();
const recentOther = new Map<string, Promise<Raw>>();
export function loadSeries(path: string) {
  if (demoMode || path.endsWith("/network.json")) return loadJson<Raw>(path);
  const pair = path.includes("/pair/");
  const cache = pair ? recentPairs : recentOther;
  const hit = cache.get(path);
  if (hit) {
    cache.delete(path);
    cache.set(path, hit);
    return hit;
  }
  if (cache.size >= (pair ? 4 : 24)) cache.delete(cache.keys().next().value!);
  const read = fetch(path).then((r) => {
    if (!r.ok) throw new Error("年度分片读取失败");
    return r.json() as Promise<Raw>;
  });
  cache.set(path, read);
  read.catch(() => {
    if (cache.get(path) === read) cache.delete(path);
  });
  return read;
}
export const layerNames = {
  c0: "一级学科 L0",
  c1: "二级学科 L1",
  f: "领域 Field",
  s: "子领域 Subfield",
};
export const layerHelp = {
  c0: "直接得分 ≥ 0.3 的 L0 与直接得分 ≥ 0.3 的 L1 的全部父级取并集。同一作品命中多个父级时各计一次，重复标签只计一次。",
  c1: "只取直接得分 ≥ 0.3 的 L1，忽略更深层级。",
  f: "全部 Topics 映射到 Field，跳过 Domain，按作品去重。",
  s: "全部 Topics 映射到 Subfield，跳过 Domain，按作品去重。",
};
export type Source =
  | "network"
  | "subject"
  | "pair"
  | "coverage"
  | "entropy"
  | "fit"
  | "bfs"
  | "cd5"
  | "bands"
  | "types";
export type Spec = {
  id: string;
  title: string;
  unit: string;
  source: Source;
  columns: [string, string][];
  meaning: string;
  formula: string;
  symbols: string;
  limit: string;
};
const chart = (
  id: string,
  title: string,
  unit: string,
  source: Source,
  columns: [string, string][],
  meaning: string,
  formula: string,
  symbols: string,
  limit: string,
): Spec => ({
  id,
  title,
  unit,
  source,
  columns,
  meaning,
  formula,
  symbols,
  limit,
});
const latex = String.raw;
const review = "固定快照回溯，早期作品会受后来补录影响。2026 年仅截至 10 月 14 日。";
const counting = "多标签作品在每个命中学科各计一次，不能跨科相加还原全网。";
const fitNote =
  "指数只描述尾部，不能据此认定服从幂律。" +
  (!demoMode
    ? "候选尾部至少含 1,000 个样本及 5 种度值。按 KS 选起点，固定起点自举 99 次，p = (1 + 模拟 KS 不小于观测值的次数) / 100。条件不足时断线。"
    : "示例用近似拟合，不作研究推断。");
const pathNote = "作品按出度分层抽源，有向 BFS 不计自身。样本有限，缺少标准误不能理解为误差为零。";
export const charts = [
  chart(
    "works",
    "累计作品",
    "部",
    "network",
    [["nodes", "作品"]],
    "截至各年末已发表的入组作品，包含孤立作品及 1900 年前存量。",
    latex`N_t=\sum_i [y_i\le t]`,
    "i 为按 ID 去重的入组作品，t 为横轴年，yᵢ 为已知发表年，方括号表示条件成立计 1。",
    review,
  ),
  chart(
    "links",
    "累计引用",
    "条",
    "network",
    [["edges", "引用"]],
    "施引作品指向被引作品，去掉自环和同向重复引用。两端均发表后才计入。",
    latex`M_t=\sum_{i\to j}[\max(y_i,y_j)\le t]`,
    "i → j 是入组作品间的引用，yᵢ、yⱼ 是发表年，两者较晚者不超过横轴年 t 才计 1。",
    "任一端缺年则另列，不能用施引年替代。" + review,
  ),
  chart(
    "added",
    "年度新增",
    "部 / 条",
    "network",
    [
      ["addedNodes", "作品 · 部"],
      ["addedEdges", "引用 · 条"],
    ],
    "本年新计入的作品和边。1900 年需扣除截至 1899 年的存量。",
    latex`\Delta X_t=X_t-X_{t-1}`,
    "X 为累计作品数或边数。Δ 是横轴年 t 与上一年 t−1 的差。",
    "首年基数缺失则当年增量缺测。" + review,
  ),
  chart(
    "types",
    "分类型累计作品",
    "部",
    "types",
    [["article", "article"]],
    "每部作品按记录的类型计入一个类别。展开图例可对照全网和单个学科。",
    latex`N_{k,t}=\sum_{i\in V_t}[T_i=k]`,
    "Tᵢ 为作品类型，k 是图例中的类型名，Vₜ 为截至 t 年末所选作品集，条件成立计 1。",
    "类型和学科是不同维度。排除图书类及缺失类型时，相关类别不再列入图例。",
  ),
  chart(
    "coverage",
    "学科覆盖",
    "部",
    "coverage",
    [
      ["covered", "至少一科"],
      ["multi", "至少两科"],
    ],
    "分别统计在该层命中一个及以上、两个及以上学科的不同作品。",
    latex`C_t(r)=\sum_{i\in V_t}[|L_i|\ge r]`,
    "Vₜ 为截至 t 年末的作品集，Lᵢ 为作品 i 的去重标签集合，标签数达到 r 个计 1，r 取 1 或 2。",
    "未命中标签的作品仍保留在全网。" + counting,
  ),
  chart(
    "classified",
    "可分类引用",
    "条",
    "coverage",
    [["classified", "两端有标签"]],
    "两端在所选层均有标签的作品引用，每条只计一次。",
    latex`Q_t=\sum_{i\to j}[|L_i||L_j|>0]`,
    "在 t 年末图中，i 引用 j。Lᵢ、Lⱼ 是两端的标签集合，两个集合大小之积为正计 1。",
    "标签全计数之后，学科引用权重和可能更大。",
  ),
  chart(
    "population",
    "学科作品",
    "部",
    "subject",
    [
      ["nodes", "累计"],
      ["addedNodes", "新增"],
    ],
    "命中该学科的作品存量与年度新增。",
    latex`N_{A,t}=\sum_{i\in V_t}[A\in L_i]`,
    "Vₜ 是截至 t 年末的作品集。作品 i 的标签集 Lᵢ 含学科 A 时计 1，新增是相邻年累计差。",
    counting,
  ),
  chart(
    "internal",
    "学科内引用",
    "条",
    "subject",
    [
      ["within", "累计内引"],
      ["addedEdges", "新增内引"],
    ],
    "年度学科矩阵保留对角线。内引要求施引和被引作品都归属该学科。",
    latex`w_{AA}=\sum_{i\to j}[A\in L_i\cap L_j]`,
    "i 引用 j，Lᵢ 和 Lⱼ 是两端标签集。学科 A 在交集中时权重 w 增 1，新增内引取相邻年差。",
    "学科内引不等于作品自引。" + counting,
  ),
  chart(
    "degree",
    "跨学科邻居",
    "个学科",
    "subject",
    [
      ["inDegree", "入度"],
      ["outDegree", "出度"],
    ],
    "入度看引用本学科的其他学科数，出度看本学科引用的其他学科数。",
    latex`d^+_A=\sum_{B\ne A}[w_{AB}>0]`,
    "A 为所选学科，B 为其他学科。w₍AB₎ 是 A 引 B 的次数，大于零计 1。d⁺ 为出度，交换下标得到入度 d⁻。",
    "排除对角线，重复出现的学科邻居只计一次。",
  ),
  chart(
    "weight",
    "跨学科引用权重",
    "次",
    "subject",
    [
      ["inWeight", "入权"],
      ["outWeight", "出权"],
    ],
    "在保留学科多重归属的前提下，分别累计外部被引与外部引用次数。",
    latex`s^+_A=\sum_{B\ne A}w_{AB}`,
    "A 为所选学科，B 为其他学科。w₍AB₎ 是 A 引 B 的次数，s⁺ 为出权，交换下标得到入权 s⁻。",
    counting,
  ),
  chart(
    "flows",
    "学科间引用",
    "次",
    "pair",
    [
      ["forward", "正向"],
      ["reverse", "反向"],
    ],
    "每条年度作品边对两端标签的笛卡尔积全计数。箭头从施引学科指向被引学科，参照学科可作为任一端。",
    latex`w_{AB}=\sum_{i\to j}[A\in L_i][B\in L_j]`,
    "i 引用 j，标签集合分别为 Lᵢ 和 Lⱼ。施引端含 A 且被引端含 B 时，权重 w₍AB₎ 加 1。",
    "反向单独计数，对角线见学科内引用。" + counting,
  ),
  chart(
    "overlap",
    "共同归属作品",
    "部",
    "pair",
    [["overlap", "交集"]],
    "同一作品同时属于两个学科时，按作品 ID 计一次。",
    latex`O_{AB}=|V_A\cap V_B|`,
    "Vₐ 和 Vᵦ 分别是当年归属学科 A 和 B 的作品集，竖线表示交集的作品数。",
    "共同归属和共同被引来自不同集合。",
  ),
  chart(
    "gd",
    "入向 Google 距离",
    "无量纲",
    "pair",
    [["distance", "距离"]],
    "对引用这两个学科的来源作品分别去重。共同来源越多，其他条件相同时距离越小。",
    latex`D=\frac{\ln(\max(a,b)/c)}{\ln(N/\min(a,b))}`,
    "a、b 分别是引用两科的不同来源作品数，c 是共同来源数，ln 是自然对数。N 为当年入组作品总数，含孤立和未分类作品。",
    "四个学科层级均提供 GD。空集合、零交集或分母为零时缺测。保留大于 1 的值。",
  ),
  chart(
    "entropy",
    "一维结构熵",
    "比特",
    "entropy",
    [["H", "结构熵"]],
    "对每年全网或学科内部作品图忽略方向，合并互引，以节点度占比衡量连接分散程度。",
    latex`H=-\sum_{i:d_i>0} p_i\log_2 p_i`,
    "dᵢ 为作品 i 的无向度，pᵢ 为 dᵢ 除以总度。对正度项以 2 为底求熵。",
    "无边时缺测，跨规模比较还需查看归一化结果。",
  ),
  chart(
    "normalized",
    "归一化结构熵",
    "无量纲",
    "entropy",
    [["Hnorm", "归一化"]],
    "将结构熵除以当年图中正度节点数对应的最大熵。",
    latex`H_*=H/\log_2 n_+`,
    "H 为无向结构熵，n₊ 为无向正度节点数。",
    "正度节点不足两个时缺测。与旧专题的归一化口径分开。",
  ),
  chart(
    "bands",
    "作品入度与出度分布",
    "部",
    "bands",
    [
      ["in.0", "入度 0"],
      ["out.0", "出度 0"],
    ],
    "按当年作品图的度值分箱，图例可切换学科、方向和区间。入度统计被引，出度统计引用。",
    latex`F_j=\sum_i [b_j\le d_i<b_{j+1}]`,
    "Fⱼ 为第 j 箱作品数，dᵢ 是作品 i 在所选方向的度。箱从下界 bⱼ 开始，含左不含右，最后一箱没有上界。",
    "各箱频数单位为作品数。作品逐年可能换箱，因此单箱计数可以下降。",
  ),
  chart(
    "power",
    "入度与出度幂律",
    "指数 α（无量纲）",
    "fit",
    [
      ["in.alpha", "入度"],
      ["out.alpha", "出度"],
    ],
    "分别拟合年度作品图入度与出度的正度尾部。起点由各自的拟合结果给出。",
    latex`P(k)=k^{-\alpha}/\zeta(\alpha,m)`,
    "P(k) 是尾部给定度数 k 的概率，m 是起点，ζ 为归一化常数。指数 α 越大尾部衰减越快。",
    fitNote,
  ),
  chart(
    "reach",
    "作品可达率 · 探索性估计",
    "% / 百分点",
    "bfs",
    [
      ["reach", "可达率"],
      ["reachSE", "标准误 · 百分点"],
    ],
    "按层估计沿引用方向能到达的不同作品有序对占比。",
    latex`R_{\%}=100\frac{\sum_h N_h\bar r_h}{N(N-1)}`,
    "N 为年度作品数，Nₕ 为层 h 的作品数，r̄ₕ 是层内样本源的平均可达数。R 以百分数表示，标准误用百分点。",
    pathNote,
  ),
  chart(
    "hops",
    "作品可达平均距离 · 探索性估计",
    "跳",
    "bfs",
    [
      ["mean", "平均距离"],
      ["meanSE", "标准误"],
    ],
    "按层加权估计可达点对的总距离，再除以可达点对估计数。",
    latex`D=\frac{\sum_h N_h\bar t_h}{\sum_h N_h\bar r_h}`,
    "t̄ₕ 为层内源距离总和的样本均值，r̄ₕ 为平均可达数，Nₕ 为该层总体。",
    pathNote,
  ),
  chart(
    "cd",
    "作品 CD5 与逐科均值",
    "指数（无量纲）",
    "cd5",
    [["mean", "平均 CD5"]],
    "横轴为焦点作品发表年 y。仅观察其后五个完整自然年，按作品计算后对有效作品取算术平均。",
    latex`CD_5=(i-j)/(i+j+k)`,
    "后续作品按 ID 去重。i 只引焦点，j 同引焦点与至少一条有效参考，k 只引有效参考。",
    "无有效参考或零分母时缺测。2026 年未完整，最晚可用队列为 2020 年。样例只说明单篇计算。",
  ),
];
export const isGlobal = (spec: Spec) => spec.source === "network" || spec.source === "bfs";
export const allowsNetwork = (spec: Spec) =>
  ["entropy", "fit", "cd5", "types", "bands"].includes(spec.source);
export type Curve = {
  name: string;
  file: string;
  key: string;
  prefix?: string;
  swapped?: boolean;
};
export function curves(spec: Spec, layer: Layer, labels: Label[], a?: Label, b?: Label): Curve[] {
  const { source } = spec;
  return spec.columns.map(([key, title]) => {
    if (source === "pair" && a && b) {
      const names = key === "reverse" ? [b.name, a.name] : [a.name, b.name];
      return {
        name: names.join(spec.id === "flows" ? " → " : spec.id === "gd" ? " ↔ " : " ∩ "),
        file: "pair/" + Math.min(a.label, b.label),
        prefix: String(Math.max(a.label, b.label)),
        key: a.label > b.label && spec.id === "flows" ? (key === "forward" ? "reverse" : "forward") : key,
        ...(a.label > b.label && spec.id === "gd" ? { swapped: true } : {}),
      };
    }
    if (source === "coverage") return { name: title, key, file: layer + "/coverage" };
    if (isGlobal(spec)) return { name: title, key, file: source };
    return {
      name: (a?.name ?? "作品全网") + " · " + title,
      key,
      file: source + "/" + (a?.label ?? -1),
    };
  });
}

export type PointInfo = { values: Values; notes: string[]; sources?: Values };
export type Network = {
  nodes: Values;
  edges: Values;
  futureNodes?: number | null;
  futureEdges?: number | null;
  unknownNodes: number | null;
  unknownEdges: number | null;
  pre1900Nodes: number | null;
  pre1900Edges: number | null;
};
const integerFormat = new Intl.NumberFormat("zh-CN");
export const num = (v: number | null | undefined) =>
  v == null ? "缺测" : Number.isSafeInteger(v) ? integerFormat.format(v) : String(v);
// Shift the decimal point without displaying binary multiplication noise.
function percentFromRatio(x: number) {
  const [base, exp] = String(x).split("e");
  return Number(base + "e" + (Number(exp ?? 0) + 2));
}
type Stratum = {
  stratum: number | string;
  sample: number;
  population: number;
  weight: number | null;
  reachVar?: number | null;
  meanVar?: number | null;
};
type Example = {
  wid: string | number;
  i: number;
  j: number;
  k: number;
  cd: number;
};
type Raw = Record<string, unknown>;
export async function points(g: number, curve: Curve, net: Network): Promise<PointInfo> {
  const file = interim && curve.file === "bfs" ? "bfs_interim" : curve.file;
  const raw = await loadSeries(root + g + "/" + file + ".json");
  const row = curve.prefix ? (raw[curve.prefix] as Raw) : raw;
  const [key, sub] = curve.key.split(".");
  if (curve.file.startsWith("bands/")) {
    if (JSON.stringify(row.lower) !== JSON.stringify(lower)) throw new Error("分箱边界错误");
    const bins = row[key] as number[][];
    if (bins.length !== 127) throw new Error("分箱年份错误");
    return {
      values: bins.map((r) => r[Number(sub)]),
      notes: bins.map(
        (r) => "度值 " + binTitle(Number(sub)) + "，图内共 " + num(r.reduce((a, b) => a + b, 0)) + " 部作品",
      ),
    };
  }
  const series = (sub ? row[key] : row) as Record<string, Values>;
  const values = series[sub ?? key];
  if (curve.file.startsWith("types/") && !Object.hasOwn(row, key))
    return {
      values: net.nodes.map(() => 0),
      notes: net.nodes.map(() => "该类别全期未出现，按导出约定计零"),
    };
  const percent = curve.key.startsWith("reach");
  if (values.length !== (curve.file.startsWith("cd5/") ? 121 : 127)) throw new Error("年度数组长度错误");
  const notes = values.map((v, i) => {
    const status = (series.status as (number | string | null)[] | undefined)?.[i];
    const reasons: Record<string, string> = {
      no_edges: "无有效边",
      insufficient_tail: "尾部样本或不同度值不足",
      no_valid: "无有效作品",
      pending: "待计算",
      pilot: "试算，未提供标准误",
      se_undefined: "标准误未定义",
      no_reach: "没有可达作品对",
      bootstrap_incomplete: "模拟未完成",
    };
    const reason = v === null ? "缺测 · " + (reasons[String(status)] ?? status ?? "无有效记录") : "";
    if (curve.file === "bfs") {
      const strata = (row.strata as (Stratum[] | null)[])[i];
      return [
        reason,
        interim ? "临时试算，未验收" : finalBfs ? "按年抽样" : "试算",
        (row.exploratory as boolean[] | undefined)?.[i] ? "探索性估计" : "",
        (row.zeroVarianceWarning as boolean[] | undefined)?.[i]
          ? "零方差警告，样本内无变动不表示没有抽样误差"
          : "",
        strata ? "共抽取 " + strata.reduce((t, s) => t + s.sample, 0) + " 源" : "",
        strata
          ?.map(
            (s) =>
              "层 " +
              s.stratum +
              " · " +
              s.sample +
              "/" +
              s.population +
              " · 权重 " +
              (s.sample === 0 && s.weight === null ? "无需抽样" : num(s.weight)) +
              (s.reachVar !== undefined ? " · 方差贡献 " + num(percent ? s.reachVar : s.meanVar) : ""),
          )
          .join("，") ?? "分层缺测",
        "标准误 " +
          num(
            percent && series.reachSE[i] != null
              ? percentFromRatio(series.reachSE[i]!)
              : percent
                ? null
                : series.meanSE[i],
          ) +
          (percent ? " 个百分点" : " 跳"),
      ]
        .filter(Boolean)
        .join(" · ");
    }
    if (curve.file.startsWith("cd5/")) {
      const ex = (row.example as (Example | null)[])[i];
      return [
        reason,
        "有效 " + num(series.valid[i]) + " 部",
        series.n &&
          "队列 " +
            num(series.n[i]) +
            " 部，缺参考 " +
            num(series.noRef[i]) +
            " 部，零分母 " +
            num(series.zero[i]) +
            " 部",
        ex &&
          "作品 " +
            ex.wid +
            "（" +
            ex.i +
            " − " +
            ex.j +
            "）/（" +
            ex.i +
            " + " +
            ex.j +
            " + " +
            ex.k +
            "）= " +
            num(ex.cd),
      ]
        .filter(Boolean)
        .join(" · ");
    }
    if (sub)
      return [
        reason,
        ...(series.zero
          ? [
              "零度 " + num(series.zero[i]),
              "正度 " + num(series.positive[i]),
              "最大度 " + num(series.maximum[i]),
              "均值 " + num(series.mean[i]),
            ]
          : []),
        "起点 " + num(series.xmin[i]),
        "尾部 " + num(series.nTail[i]),
        "KS " + num(series.ks[i]),
        "p " + num(series.p[i]),
        "模拟 " + num(series.B[i]),
        "幂律减离散对数正态 LLR（nat）" + num(series.llr[i]),
      ]
        .filter(Boolean)
        .join(" · ");
    if (key === "distance")
      return [
        v === null && typeof status === "number"
          ? (["缺测", "来源为空", "无共同来源", "分母为零"][status] ?? reason)
          : reason,
        "a " + num((curve.swapped ? series.b : series.a)[i]),
        "b " + num((curve.swapped ? series.a : series.b)[i]),
        "c " + num(series.c[i]),
        "N " + num(net.nodes[i]),
      ]
        .filter(Boolean)
        .join(" · ");
    if (key === "H" || key === "Hnorm")
      return [reason, "正度节点 " + num(series.nPositive[i]), "无向总度 " + num(series.volume[i])]
        .filter(Boolean)
        .join(" · ");
    if (i === 0 && key.startsWith("added")) {
      const prior = row["pre1900" + key.slice(5)] as number | null;
      return prior === null ? "缺少 1899 存量，无法拆分首年新增" : "1899 年末 " + num(prior);
    }
    return reason;
  });
  return {
    ...(file.startsWith("bfs") && series.sources ? { sources: series.sources } : {}),
    values: percent ? values.map((v) => (v === null ? null : percentFromRatio(v))) : values,
    notes,
  };
}
