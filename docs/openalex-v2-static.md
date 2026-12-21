# OpenAlex V2 年度图的静态数据

首页、图表库、旧版基础统计均可进入 `/charts/openalex-v2`。使用 OpenAlex 2026-10-14 快照和 `20261014-v2-rc2d8` 展示版本。旧专题、历史序列和 V1 数据各有独立路由与口径。参见[逐图定义与算例](openalex-v2-chart-coverage.md)和[数值精度](openalex-v2-precision.md)。

## 从干净检出构建

使用 Node 22.13+ 或 24。安装依赖之后可离线构建，无需数据下载、环境变量、数据库、Git LFS 或专用解包软件。

```sh
npm ci
npm run verify:v2
npm run lint
npm test
npm run build
npm run preview
```

- 默认构建先编译网页，随后由 `scripts/openalex/static-v2.mjs` 在 dist 输出中校验并写入静态 JSON。任何缺包、压缩文件哈希不符、路径违规、重复、截断、超限或内容摘要不符都使该命令失败。仅成功构建的 dist 可以使用。
- `npm run dev` 自动将数据展开到忽略的 .openalex-cache 目录，并通过 Vite 同源读取。切换数据版本后如缓存失效，移走该缓存再运行。部署仅需 dist，浏览器不会接触封装包。
- `npm run verify:v2` 只在内存中校验并解包。测试中另有一项使用科研原始数据的可选独立复核，默认跳过。开发浏览器回归可用 Python Playwright 与 Chrome 执行以下命令。

```sh
python scripts/openalex/browser-v2-methods.py dist --production
python scripts/openalex/browser-v2-audit.py dist --production
python scripts/openalex/browser-v2-audit.py dist --production --measure
python scripts/openalex/browser.py
```

## 封装、容量与更新

仓库目录 `datasets/openalex/20261014-v2-rc2d8` 下有 85 个 Brotli 文件，合计 413,741,771 字节，最大 11,424,373 字节。分组与指标目录分开，按路径字典序排列，单份解压最多 40 MiB。每个记录为相对路径、空格、字节数、换行和对应 JSON 原字节。manifest.json 存每包文件数、长度和 SHA-256。解包程序限制允许的路径和字节数，同时独立锁定拼接内容的 SHA-256，防止连包带清单一起误换。更新版本须先重新完成原值校验、显示精度和排序检查，再针对新版本更新路径与清单指纹，运行 `node scripts/openalex/static-v2.mjs pack <verified-display-directory>`，核对并锁定输出摘要。不要直接编辑压缩文件。

恢复 16,313 个 JSON，共 1,587,146,490 字节。另写一份版本标识，审计原表和明细不随站点分发。工作区的 Git 数据和解出的文件都会占用磁盘。完整检出约增加 395 MiB 压缩数据，后续替换会继续增加 Git 历史体积。站点共 16,581 文件，最大资产 2,179,456 字节。按 [Cloudflare Pages 限制](https://developers.cloudflare.com/pages/platform/limits/)的 20,000 个文件与单文件 25 MiB 检查。构建限制 20 分钟，实际托管耗时和压缩传输由运行环境决定。静态内容按可见图和用户选择加载。初次只读取索引及当组网络，合计 37,887 字节，逐片 gzip 6 合计 11,314 字节。

V2 使用按组、分类层、学科、指标和学科对拆分的同源 JSON。路径和样本来自正式抽样。候选对照与示例工具仅在显式指定的隔离模式下使用。学科对取较小编号的分片，参照在右侧时互换方向。前端仅保留最近 4 个学科对分片和 24 个其他详情分片，以及当前图例使用的年度线。
