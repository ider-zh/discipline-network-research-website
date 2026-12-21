# OpenAlex 基础统计与历史专题拆分

2026-12-21 · [原专题盘点](chart-inventory.md) · [20261014-v1 数据口径](openalex-results.md)

## 入口和职责

基础统计有三个互斥视图。切换时卸载旧图，分开读取快照。历史图不会请求 20261014-v1 的作品总数、引用数或分类数据。删除了原先在两个专题上重复出现的全网摘要和独立的旧增长实现。目录从 43 项合并为 42 项，原路径仍可用。

|原图或入口|本次处理|组件和访问方式|
|---|---|---|
|全网作品增长、度分布、学科引用流向|20261014-v1 的七份静态数据文件与算法不变，三个图仍在新版快照中|OpenAlexFoundationsView → OpenAlexSnapshot，`/charts/openalex-foundations`|
|Node & Edge Statistics|原六条历史基础序列移入历史增长，不再单列同一功能|OpenAlexGrowth，`/charts/openalex-node-edge` 重定向到 `/charts/openalex-foundations?view=growth`，保留查询参数、锚点，支持 type 或 metric 指定原字段|
|Network Entropy 的网络节点数|方向节点数从混合文件中抽出，仅在基础模块画趋势。支持按原学科、方向、年查阅|OpenAlexSubjectSize，`/charts/openalex-foundations?view=size`。兼容 `/charts/openalex-entropy?metric=nodes`|
|Network Entropy 的三种熵|专题默认结构熵，保留度分布熵、结构熵、标准结构熵及方向、学科多选、年度、缩放和下载。年度表按同学科、同方向、同年读取原结构熵节点数作为上下文|OpenAlexEntropyView，`/charts/openalex-entropy`。结构熵和节点数之间往返传递 direction、subject、year，节点数页回链明确进入结构熵|
|Topics & Concepts Tree (2026)|不在静态站内计算分类树，保留目录外链和旧址跳转|ExternalRedirectView，`/charts/openalex-concepts` → https://openalex-omni-tree-demo.nikepai.com/|
|首页笔记中的 OpenAlex 专项|保留学科复杂度、点边 DX 的原内链。自恋度、Google 距离、幂律当年及趋势只有外部路径，仓库没有对应的 OpenAlex 结果表或视图，未用本地数据替换|原始 notes/home.json 中 wiki.nikepai.com/v2/demo/openalex/ 下的 reference-stats、subject-google-distance-2022 和 power-law-2022 的 tab=a、b 均未改动|

原盘点的其余 39 个目录项沿用原路由、数据和视图。逐项来源见[原表](chart-inventory.md)。其中 MAG 距离网络及气泡、Wikipedia 有向距离、两类 Wikipedia 熵、MAG 学科熵和 MAG/WM 度分布均有各自来源，没有混入 OpenAlex 数据。没有从外站导入或改写任何专项结果。

## 字段对照

源文件目录为 public/data，派生目录为 public/data/openalex/history-v1。增长文件保留原始 title，原 x 年份从十进制字符串转成数值，y 保留原值。方向 D 逐一对应 In、Out、Undirected，学科名由原文件名还原。快照年份 1900–2022 沿用原专题定义，原始熵文件没有单独的年份列。

|旧文件 / 字段|派生文件 / 字段|图表、覆盖与约束|
|---|---|---|
|openalex-node-edge.json · node.x/y|base/growth.json · node.years/values|累计节点，1900–2022|
|同上 · edge.x/y|edge.years/values|累计引用边，1900–2022|
|同上 · fos.x/y|fos.years/values|累计学科，1901–2022|
|同上 · node_dx.x/y|node_dx.years/values|节点年增量，首值 0，1900–2022|
|同上 · edge_dx.x/y|edge_dx.years/values|边年增量，首值 0，1900–2022|
|同上 · fos_dx.x/y|fos_dx.years/values|学科年增量，首值 331，1901–2022|
|openalex-entropy/structEntropy/学科.json · DLength|base/size/D.json · years、series[学科]|25 学科 × 3 方向 × 123 年，共 9,225 个节点数。基础页趋势和专题上下文共用|
|同上 · DE|operators/structure/D.json · years、series[学科]|结构熵，9,225 个原始值|
|同上 · DSE|operators/normalized/D.json · years、series[学科]|标准结构熵，9,225 个原始值。未用节点数重新归一化|
|openalex-entropy/degreeEntropy/学科.json · DE|operators/degree/D.json · years、series[学科]|度分布熵，38 学科 × 3 方向 × 123 年，共 14,022 个值。源文件无节点数，不附加其他数据集的节点数|

历史增长源为 openAlex_nobook_notypenull，确切构库 SQL 与历史时间点没有得到证实。结构熵的 DLength 是各方向各学科的历史网络规模，不代表全网节点数。两种历史来源也不拼接。全部导出保留 JSON 数值精度，图下熵值读数显示六位小数，原精度文件可下载。旧界面硬编码 21 学科，现按各指标文件展示完整 38 / 25 学科。切换到缺少某学科的指标时提示缺项和当前选择，未补零。13 个结构熵空文件见[原缺口清单](chart-inventory.md#已知缺口)。

## 验收与复现

- scripts/openalex/split-history.mjs 仅离线读取原清单及 64 份原文件，先校验 SHA-256、键集、年轴和数值，再输出 13 个独立文件。src/data/openAlexHistory.ts 提供历史基础数据访问、口径与年份查找，src/data/openAlexEntropy.ts 单列算子。OpenAlexHistorySeries 复用选择器、折线图和年度读数。节点数失败时仅该列提示缺失，熵图和原值仍可查阅。
- 用 git cat-file --batch 逐份比对 487a5ee 的 public/data 下 153 个文件，统一 LF 后全部字节一致。按路径排序，将 UTF-8 路径、零字节和文件 SHA-256 原始字节依次累积，整体 SHA-256 为 `147ada1d75520ccc4382e33df10ae4c3e8815e7d7cf248f1f6440c51c8abf8a2`。另核对 64 份历史来源和 7 份新版文件的清单哈希。
- 单测逐点比对 736 个增长数值、9,225 个节点数和 32,472 个熵值，完整保留各自年轴和方向。示例为 2022 年 Mathematics 入度结构熵 20.93275999461627，对应节点数 6,703,143。
- 生产构建用 Chrome 无头模式测 1440 × 960 和 390 × 844。覆盖旧增长路径、锚点、六指标、四层学科、缺失学科提示、三类熵及三方向、年度上下文往返、单独阻断节点数请求、历史页网络请求隔离、外部树跳转目标。外站跳转在浏览器中拦截验证，未检查外站服务可用性。历史增长 JSON 的 Brotli 大小约 2.4 KB，默认入度结构熵与节点数合计约 30.1 KB，单个分包最大约 27.9 KB。
- 7 个测试文件、27 项测试通过，lint 和构建通过。构建仍有原 ChartNotes 分包超过 500 kB 的提示。只在本地分支提交，未改线上或执行源库同步。

```sh
npm run data:openalex-history -- --check
npm test
npm run lint
npm run build
python scripts/openalex/browser.py
```

去掉第一行的 `-- --check` 可从已校验的本地数据重新生成历史分包。浏览器验收使用 Python Playwright 与 Chrome。

[历史增长](screenshots/openalex-history-growth.png) · [历史节点数](screenshots/openalex-history-size.png) · [熵专题桌面](screenshots/openalex-entropy-1440.png) · [熵专题手机](screenshots/openalex-entropy-390.png) · [新版学科](screenshots/openalex-snapshot-fields.png) · [新版度分布](screenshots/openalex-snapshot-mobile.png)
