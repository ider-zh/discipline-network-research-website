# OpenAlex 20261014-v1 全量统计及复现

2026-12-21 · [计划](openalex-plan.md) · [42 个原专题](chart-inventory.md) · [表结构、行数与导出校验值](openalex-operator-manifest.json)

## 本次范围

对照两个快照副本，仅发现 20261014，两个顶层 manifest 的 SHA-256 均为 `5abb166c4ae115f8aac56021dbc1eed823e044b48406af146537485fba7f03cc`。这是本机核实的最新完整版本，未推断云端是否更新。使用 NVMe 副本。21 个实体合计 586,176,148 条，800,893,070,274 字节。3,108 个 Parquet 加 22 份 JSON 清单和 works/deleted_ids.csv.gz 对应 3,131 个正式对象。实际目录有 3,141 个文件，10 个额外的 .parquet.随机后缀 临时文件未参与。逐份核对实体清单、文件大小和 Parquet 页脚行数，未对每份原文件逐字节哈希。全部 1,898 份作品文件同一模式，删除记录与当前作品 ID 交集为 0。

## 作品图

参考 graph-computing-go@c3de4ed 的 internal/openAlexEntropy/degreeStats.go、openAlexEntropy.go，graph-entropy-go@d0c551e 的 graph/graph.go，以及 openalex-load-go@20ac456 的 internal/openalex/load/load_to_mongo.go。图方向是 works.id → referenced_works 中的目标。源实现按发表年筛作品再保留内部边，邻接切片保留重复和自环，边构图只生成非孤立节点。为支持覆盖分析，全库作品表另保留零度节点。原始内部图与清洗图均计算，网站默认清洗图。

|项目|数量|
|---|---:|
|作品，含所有类型和缺发表年记录|464,765,485|
|有原始参考文献的作品|123,012,599|
|原始引用条目|3,089,492,607|
|目标不在当前作品集合的引用条目|121,950,635|
|空或无效目标标记|0|
|内部原始边，含自环|2,967,541,972|
|自环|1,086,392|
|非自环内部边的额外重复项|0|
|去自环、按有向作品对去重后|2,966,455,580|
|原始内部图非孤立作品|159,427,118|
|清洗后非孤立作品 / 孤立作品|159,341,153 / 305,424,332|
|清洗后入度为零 / 出度为零|351,488,416 / 342,189,474|
|最大入度 / 出度 / 总度|1,803,835 / 5,000 / 1,803,863|

主键索引未发现重复或空作品 ID。目标缺失按条目计，未推断缺失原因或补入外部节点。引用数组长度与 referenced_works_count 一致。清洗后入度和与出度和各为 2,966,455,580，总度和为 5,932,911,160。内部原始图相应为 2,967,541,972 和 5,935,083,944。精确度频表包括零度，复现边构图的非孤立分布时从每种度的零桶扣除该口径孤立数。未使用 cited_by_count 代替内部入度。网页度分布按 0、1、2–3、4–7 等区间合并。

## 学科图

按层独立映射。Concepts 使用作品直接给出的 level 0、1 且 score > 0 的标签，沿用加载器。65,026 个概念的 ancestors 一列全空，不能据此还原父子关系，未把子级反推至父级。441,795,473 部作品至少一个原始概念。Topics 字典有 4 个 Domain、26 个 Field、252 个 Subfield、4,516 个 Topic。按作品全部 topics 中内嵌的 field.id、subfield.id 去重，不计 Domain。1,252,341,075 个 Topic 分配与字典层级匹配，primary_topic 与首个 Topic 的 ID 无差异。只计主主题会改变跨学科归属。

|层|字典数 / 有作品|覆盖作品|覆盖率|多标签作品|去重归属行|
|---|---:|---:|---:|---:|---:|
|Concepts 0|19 / 19|437,875,481|94.21%|278,698,322|935,179,121|
|Concepts 1|284 / 284|349,754,633|75.25%|251,656,354|895,646,098|
|Field|26 / 26|417,447,025|89.82%|276,084,123|750,278,053|
|Subfield|252 / 252|417,447,025|89.82%|385,174,109|1,044,297,926|

分母均为全库作品。每条清洗后作品边，两端本层标签集合 A、B 的 A × B 各贡献 1 次。空集合不贡献，未作分数分摊，因此学科权重可以超过作品边数。同一学科的引用单列，外部入度和出度为去掉对角线的不同邻居数，外部入权和出权为对应方向的次数和。

|层|两端有标签的作品边|非对角有向学科对|外部权重|内部权重|
|---|---:|---:|---:|---:|
|Concepts 0|2,963,513,449|342|10,240,646,560|3,833,097,758|
|Concepts 1|2,829,438,812|80,364|25,360,787,303|3,600,970,216|
|Field|2,939,260,541|650|6,509,993,043|3,817,037,903|
|Subfield|2,939,260,541|63,169|14,246,477,795|3,954,294,782|

每层的入度和、出度和均等于非对角学科对数，入权和、出权和均等于外部权重，对角线与内部权重一致。学科明细见 disciplines 和 flows 表。示例为 Field 的 Engineering，101,767,198 部作品，入度和出度均为 25，外部被引 649,361,808、外部引用 729,256,903、内引 474,084,081。

## 与旧图对照

历史增长取自 openAlex_nobook_notypenull，精确构库 SQL、过滤项及快照时点无法从仓库确认。旧图的 node_dx、edge_dx、fos_dx 自各自第二年起逐项等于一阶差分，首值保留上游定义。修正展示标签，未改旧数据。新图按 publication_year 累计，边从两端发表年份较大者开始计入，非孤立作品从第一条可用边开始计入。作品年份跨 1007–2050，15,625,029 条缺年，仅进入全库统计，3,559 条晚于 2026，未在网页年度图中显示。网页从 1900 显示累计值，含此前作品。2026 为不完整年。

|截至|旧作品|新版作品|旧引用|新版清洗引用|
|---|---:|---:|---:|---:|
|1900|51,588|2,280,847|5,323|103,861|
|2000|46,729,105|90,766,867|197,939,808|318,075,901|
|2010|79,224,548|164,021,528|474,133,057|785,336,985|
|2022|148,142,844|325,127,935|1,376,243,830|2,225,689,095|
|2026|—|449,136,897|—|2,965,169,770|

截至 2022，新版多 176,985,091 部作品和 849,445,265 条引用。仅用 type 非空且不等于 book 模拟旧库名称，保留 book-chapter，仍有 317,646,443 部作品和 2,133,098,762 条边。全库 type 空值为零，book 共 9,639,949。差异无法仅归因于图书过滤，不能把两版直接拼接。旧 fos 的 2022 数为 65,021，旧定义未证实，不能与新版 19 或 284 个单层学科直接比较。历史熵按旧学科、方向及指标保留，未重算熵。

## 基础表及下游约定

独立计算目录约 64 GiB，完整字段见 operator-manifest.json。表按相对路径读取。作品 ID 为去除 URL 和 W 前缀的 64 位整数，学科主键必须带层，l=0、1、2、3 顺序对应 c0、c1、f、s。用 wid 联结，不依赖文件内部顺序。

- projection/*.parquet 保留原引用数组、正分概念层、Topic 和主 Topic，可重算其他权重。概念 ID 去掉 C 前缀，Field 与 Subfield 取路径末段整数。根目录五张分类字典保留 URL。
- full/works/*.parquet 含发表年 y、类型、清洗与内部原始度、首次可定年非孤立年份 active_year，0 表示无可定年内部简单边。full/edges/*.parquet 为简单边 src、dst。
- members/{c0,c1,f,s}.parquet 每行 wid 与 label_id。tables/ 下有 types、degree、annual、annual_labels、disciplines 和 flows。annual_labels 的 observed 是截至当年的不同学科数，covered 是累计覆盖作品数。annual 的空增量代表该年未见对应事件。
- public/data/openalex/20261014-v1/ 是静态导出。annual.json 行依次为年、作品、简单边、非孤立作品、非图书作品、非图书间简单边、内部原始边。四层 JSON 的 rows 为 ID、名称、作品、入度、出度、入权、出权、内引，flows 为来源 ID、目标 ID、次数。按层懒加载，不向浏览器发送作品明细。

示例查询使用 DuckDB，返回被引用最多的外部 Field 方向对。

```sql
SELECT a.name AS citing, b.name AS cited, f.weight
FROM 'tables/flows.parquet' f
JOIN 'tables/disciplines.parquet' a ON a.l=f.l AND a.id=f.src
JOIN 'tables/disciplines.parquet' b ON b.l=f.l AND b.id=f.dst
WHERE f.l=2 AND f.src<>f.dst
ORDER BY f.weight DESC LIMIT 10
```

## 复现与验收

Linux x86-64，Python 3.13、DuckDB 1.4.4、PyArrow 23.0.1、NumPy 2.5.5、g++ 11.4。将 scripts/openalex 中的计算脚本和 graph.cpp 放入新的空目录。此实现仅针对该版字段、ID 范围及分类规模，使用稠密反查索引。保留 C++ 断言和 Python assert。使用本机受控环境或独立依赖目录，避免在旧输出目录运行。

```bash
set -e
snapshot="${OPENALEX_PARQUET_ROOT:?Supply the snapshot parquet directory}"
export OPENBLAS_NUM_THREADS=1
python project.py "$snapshot" --full
g++ -std=c++17 -O3 -fPIC -shared graph.cpp -o graph.so
python network.py fixture
python network.py sample
python network.py full
python membership.py "$snapshot"
python export.py tables
python check.py tables
```

先核验分区首、中、尾，四节点测试覆盖缺失、重复、自环、孤立与多标签，三分片样本 578,434 部作品跑通后进入全量。全量投影 323 秒，建图和写表 417 秒，归属和质量核验 186 秒，与建图并行。独立 SQL 重算各层覆盖、多标签与归属数量，逐项一致。另取 1880 分片前 10,000 条简单边回查投影引用数组与两端作品，全部通过。完整性核验未直接从旧生产数据库拉取历史明细。

本地运行 npm ci、npm test、npm run lint、npm run build 和 python scripts/openalex/browser.py，最后一项需 Python Playwright 与 Chrome。21 项测试通过。构建保留原 ChartNotes 大包警告，Node 24.3 安装时有上游引擎版本提示。1440 和 390 宽度实测无水平溢出，四层切换、方向切换和两个旧专题回链均通过。首个画布出现约 1.21 和 0.45 秒，仅为本地单次观测。默认摘要和年表合计 11,069 字节，Brotli 约 3,930 字节，最大 c1 分包 2,179,456 字节，Brotli 466,307 字节。[桌面截图](screenshots/openalex-fields.png) · [移动截图](screenshots/openalex-mobile.png)。

V1 全网与学科结果保留在 `/charts/openalex-foundations`，V2 年度图使用独立口径与路由。
