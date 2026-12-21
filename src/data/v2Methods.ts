// Method notes are shown even when a selected year or a complete series is missing.
const tex = String.raw;
type Method = {
  denominator: string;
  missing: string;
  example: string;
  calculation: string;
  notes?: string[];
  equations?: string[];
};
const count = "按作品计数，无分母。";
const absent = "真实零值保留，未提供的年份断线。";
const delta = "1900 年扣除 1899 年末存量。若缺少该基数，首年新增留空。";
const bfsNotes = [
  "按当年组内出度分为 0、1–9、10–49、50 以上（含 50）四层。零出度层不抽样，可达数和距离和为零，仍计入总体。正度层均匀无放回抽源，沿出边遍历，不计自身。",
  "正式设计每正度层先取 16 源，不足则全取，部分组年追加样本。以年度明细中的实际样本数为准。层 h 有 Nₕ 部作品、抽取 mₕ 个源，每个样本权重 Nₕ/mₕ。",
  "标准误 SE 为层方差贡献 Vₕ 之和的平方根。普查层误差为零，非普查层不足两源时标准误缺测。零方差警告表示至少一个非普查层的可达数样本无变动，仍有抽样不确定性。",
  "低出度层对起点组成敏感。以 2024 年 C 组（仅核心、不清理类型）的出度 1–9 层为例，两轮各抽 16 个起点，可达目标不足 100 万个的起点由 1 个变为 6 个。请勿把相邻年份的小幅变化解读为趋势。",
  "估计只反映抽样误差，未覆盖快照缺失和标签偏差。同年各组共享候选随机流，不能假定组间独立。",
];
const bfsEquations = [tex`SE=\sqrt{\sum_h V_h}`];
export const methods: Record<string, Method> = {
  works: {
    denominator: count,
    missing: "缺年和 2026 年后发表的作品另列。" + absent,
    example: "期初 10 部，当年发表 3 部，另有 1 部缺年。",
    calculation: "10+3=13",
  },
  links: {
    denominator: "按有向简单边计，无分母。",
    missing: "任一端缺年单列，已知年份晚于 2026 另列。" + absent,
    example: "2001 年的作品引用 2003 年的作品，该边在 2003 年首次计入。",
    calculation: "\\max(2001,2003)=2003",
  },
  added: {
    denominator: "分别对累计作品数和引用数求差，无分母。",
    missing: delta,
    example: "年末有 13 部作品、8 条边，上期有 10 部、6 条。",
    calculation: "13-10=3,\\quad 8-6=2",
  },
  types: {
    denominator: count,
    missing: "导出约定中整期未出现的类型计零，单年缺测仍断线。",
    example: "图中有 3 篇 article、2 篇 review，选择 article 时计 3 部。",
    calculation: "1+1+1=3",
  },
  coverage: {
    denominator: "图中是部数，无分母。若计算覆盖率，分母为当期全网作品数。",
    missing: "未分类作品仍计入全网。" + absent,
    example: "三部作品分别有 0、1、2 个标签。两部至少一科，一部至少两科。",
    calculation: "C_t(1)=2,\\quad C_t(2)=1",
  },
  classified: {
    denominator: "按展开前的作品边计，无分母。",
    missing: "一端无标签则不计入本层可分类边。" + absent,
    example: "一条边两端各有两个标签，计 1 条可分类边，展开后有 4 次引用。",
    calculation: "1\\times(2\\times2)=4",
  },
  population: {
    denominator: "每部作品在同一学科只计一次，无分母。",
    missing: delta,
    example: "同时属于 A 和 B 的作品给两科各加 1，全网只加 1。",
    calculation: "\\Delta N_A=\\Delta N_B=1",
  },
  internal: {
    denominator: "每个共同标签各记一条科内边，无分母。",
    missing: delta,
    example: "两端标签分别是 {A,B} 和 {A,C}，只给 A 增加一条内引。",
    calculation: "\\{A,B\\}\\cap\\{A,C\\}=\\{A\\}",
  },
  degree: {
    denominator: "统计非对角非零项的个数，无分母。",
    missing: "没有跨科邻居时度为零。" + absent,
    example: "A 引 B 三次，A 引 C 一次，另有两次内引。出度为 2。",
    calculation: "d_A^+=[3>0]+[1>0]=2",
    equations: ["d_A^-=\\sum_{B\\ne A}[w_{BA}>0]"],
  },
  weight: {
    denominator: "按非对角项全计数，无分母，不对多标签分权。",
    missing: absent,
    example: "A 引 B 三次、引 C 一次，另有两次内引，出权为 4。",
    calculation: "s_A^+=3+1=4",
    equations: ["s_A^-=\\sum_{B\\ne A}w_{BA}"],
  },
  flows: {
    denominator: "每个标签组合加 1，无分母。矩阵行施引、列被引。",
    missing: "两端任一侧没有本层标签就无该层贡献。" + absent,
    example: "{A,B} 引 {B,C}，产生 A→B、A→C、B→B、B→C 四次，其中 B→B 是内引。",
    calculation: "2\\times2=4",
  },
  overlap: {
    denominator: "按去重的作品 ID 计，无分母。",
    missing: "两科无共同作品时为零。" + absent,
    example: "A 含作品 1、2，B 含作品 2、3，共同作品只有 2。",
    calculation: "|\\{1,2\\}\\cap\\{2,3\\}|=1",
  },
  gd: {
    denominator: "分母为 ln(N / min(a,b))，N 取同一作品组当年的总数。",
    missing: "依次判定来源空集、交集为零、分母为零，均断线。没有自对 GD。",
    example: "N 为 16，两个学科各有 4 部来源作品，其中 2 部相同。",
    calculation: "D=\\frac{\\ln(4/2)}{\\ln(16/4)}=0.5",
    notes: [
      "来源作品无需自带标签。重复引用同科只计一次。引用一部跨科作品也能同时命中两科。两集合均首次命中后，来源才进入交集。",
    ],
  },
  entropy: {
    denominator: "概率分母 S 为无向简单图总度，正度节点求和。",
    missing: "S 为零时熵无定义。零度节点不贡献。",
    example: "两个节点仅有一条无向边，度各为 1，各占总度的一半。",
    calculation: "H=-2\\cdot\\tfrac12\\log_2\\tfrac12=1",
    equations: ["p_i=d_i/S,\\quad S=\\sum_i d_i"],
  },
  normalized: {
    denominator: "分母为正度节点数的以 2 为底的对数，孤立点不计入。",
    missing: "无边或正度节点不足两个时缺测。",
    example: "四个正度节点，熵为 2 比特。",
    calculation: "H_*=2/\\log_2 4=1",
  },
  bands: {
    denominator: "按落入区间的作品数计，无分母，含零度。",
    missing: "空箱计零，缺测与零频数分开。",
    example: "所选方向有三部作品的度分别为 2、4、5，落入 [2,5) 的有两部。",
    calculation: "[2\\le2<5]+[2\\le4<5]=2",
  },
  power: {
    denominator: "以 Hurwitz ζ 归一化，拟合整数度 k ≥ m，m 为尾部起点，排除零度。",
    missing: "正式拟合尾部至少 1,000 个样本且含至少 5 个不同度值。不足时指数断线，度频仍有效。",
    example: "99 次自举中有 4 次 KS 不小于观测值，条件 p 值为 0.05。",
    calculation: "p=(1+4)/100=0.05",
    notes: [
      "起点网格取前 20 个可用度值，加上从 1 到满足尾量要求的最大起点之间的 60 个等对数间距值，向上对齐实测度后去重。对 α 在 1.0001 到 16 内做离散极大似然估计。",
      "KS 是经验分布与模型分布的最大绝对差，比较各跳点两侧。选择候选中 KS 最小的起点，未穷举所有整数。",
      "固定起点和尾样本量，自举 99 次，每次重估 α。p 为模拟 KS 不小于观测值的次数加 1 再除以 100。最小 0.01，蒙特卡洛标准误最大约 0.05。未重选起点或校正多重检验。",
      "LLR 为同一尾部的幂律对数似然减去离散对数正态对数似然，单位 nat。负值表示对照在样本内拟合更好，零可能为嵌套边界，不能推出显著性。",
    ],
  },
  reach: {
    denominator: "N(N−1) 为全网不同作品有序对数。可达率乘 100 显示为百分数，标准误乘 100 后单位为百分点。",
    missing: "作品不足两部时可达率无定义。标准误未提供时保留缺测。",
    example: "4 部作品有 12 个异作品有序对，估计其中 3 对可达。",
    calculation: "100\\times3/(4\\times3)=25\\%",
    equations: bfsEquations,
    notes: [...bfsNotes, "可达率的层方差使用层内源可达数的样本方差，含有限总体修正，单位为比例平方。"],
  },
  hops: {
    denominator: "以估计的可达有序对数为分母，不平均各源的平均距离，不可达对不计作零跳。",
    missing: "无可达对则均值缺测。误差未定义时单独断线。",
    example: "三个可达对的最短距离分别为 1、1、4 跳，合计 6 跳。",
    calculation: "(1+1+4)/3=2",
    equations: bfsEquations,
    notes: [
      ...bfsNotes,
      "平均距离用一阶比率线性化，层内对每个源的距离和减去估计平均跳数乘该源可达数后计算方差，贡献单位为跳数平方。",
    ],
  },
  cd: {
    denominator: "单篇分母为 i+j+k。队列均值的分母 n 是有效作品数，逐篇求分后取算术平均。",
    missing: "没有有效参考或分母为零时不计入均值。无有效作品则均值缺测。2020 年后未满窗口。",
    example: "焦点作品有 i=3、j=1、k=4。若同年另一篇为 −0.25，两篇均值为零。",
    calculation: "(3-1)/(3+1+4)=0.25",
    equations: ["\\overline{CD_5}=\\frac{1}{n}\\sum_{u=1}^n CD_{5,u}"],
    notes: [
      "参考集合取同组完整简单图中焦点的全部出邻居，不再按参考发表年过滤。后续作品须在 y+1 至 y+5 年发表，按 ID 去重。",
      "多科作品向各命中学科贡献同一得分。不能先合计 i、j、k 再算比值。明细实例为该队列有效作品中 ID 最小的一篇。",
    ],
  },
};
