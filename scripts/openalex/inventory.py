"""Run from repo root with downloaded production ChartCard chunk and manifest."""
import re,json,sys,hashlib,subprocess
from pathlib import Path
catalog,routes=[subprocess.check_output(['git','show','6518c98:src/'+p+'.ts']).decode() for p in ['catalog','router']]
live=Path(sys.argv[1]).read_text(encoding='utf8')
manifest=json.loads(Path('public/data/manifest.json').read_bytes())
online=json.loads(Path(sys.argv[2]).read_bytes())
assert manifest==online
entries=re.findall(r'path: "(/charts/[^"]+)".*?eyebrow: "([^"]+)".*?title: "([^"]+)".*?source: "([^"]+)"',catalog,re.S)
assert len(entries)==42 and {r[0] for r in entries}==set(re.findall(r'/charts/[\w/-]+',live))
out=['# 线上专题与静态数据盘点 · 2026-12-21','',
'基准为 6518c98 和 [线上站点](https://discipline-network-research.nikepai.com/)。index-5zuHv3Dk → ChartsView-B-JsqiFd → ChartCard.vue_vue_type_script_setup_true_lang-CyhX6OOV 中 42 个路径与 src/catalog.ts 一致。线上 /data/manifest.json 与仓库 JSON 解析后相同，含 113 条记录。校验清单与本地文件，未逐一下载线上数据。','',
'路由入口 src/router.ts，视图目录 src/views，数据目录 public/data，导出器目录 scripts。快照均由 SeriesSnapshotView.vue 按 slug 加载 snapshots/同名.json，使用 dimensions、variants、series，图网络另有 links。下表脚本省略 .mjs，列出选择维度及变体数。','',
'|专题与路径|视图 / 导出器|数据文件|来源与维度|','|---|---|---|---|']
keys=set()
for path,eyebrow,title,source in entries:
    slug=path.split('/')[-1]
    snap='/snapshots/' in path
    key='snapshot-'+slug if snap else {'wikipedia-network':'wikipedia-subject-network','wikipedia-structural-entropy':'wikipedia-struct-entropy'}.get(slug,slug)
    files=[x for x in manifest['datasets'] if x['chart']==key]
    assert files or slug=='openalex-concepts'
    keys.add(key)
    view=re.search('path: "'+('/charts/snapshots/:slug' if snap else path)+r'".*?views/(\w+)\.vue',routes,re.S)[1]
    dims=''
    if snap:
        bundle=json.loads(Path('public/'+files[0]['file']).read_bytes())
        dims='、'.join(d['label'] for d in bundle['dimensions']) or '单组'
        dims+=f" · {len(bundle['variants'])} 变体"
        script='sync-apigo-snapshots' if slug in ['mag-disruption-trend','mag-average-citations','mag-field-count'] else 'sync-series-snapshots'
    else:
        script='import-upstream-static' if files and files[0]['source'].startswith('https://raw.') else 'sync-data'
        if not files: script='externalProjects.ts'
        dims={'openalex-node-edge':'1900–2022 年，节点、边、学科与增量','openalex-entropy':'学科、方向、度熵、结构熵、标准结构熵、节点','openalex-concepts':'外部层级树，旧址重定向','wikipedia-network':'节点、最小生成树距离，沿用已存文件'}.get(slug,eyebrow)
    names='、'.join(x['file'][5:] for x in files) if len(files)<5 else ('openalex-entropy/' if 'entropy' in slug else 'mag-network-*')+f'（{len(files)} 份）'
    out.append(f'|[{title}]({ "https://discipline-network-research.nikepai.com"+path })<br>{path}|{view} / {script}|{names or "外链"}|{source} · {dims}|')
assert all(x['chart'] in keys for x in manifest['datasets'])
mismatch=[x['file'] for x in manifest['datasets'] if hashlib.sha256(Path('public/'+x['file']).read_bytes()).hexdigest()!=x['sha256']]
out+=['',f'本地逐字节 SHA-256 与清单不同的文件数为 {len(mismatch)}。Windows 检出可能改变换行。']
diff=[x['file'] for x in manifest['datasets'] if hashlib.sha256(Path('public/'+x['file']).read_bytes().replace(b'\r\n',b'\n')).hexdigest()!=x['sha256']]
out+=['',f'统一 LF 后差异为 {len(diff)}，涉及 {diff or "无"}。','',
'## 已知缺口','',
'OpenAlex 旧结构熵的以下文件在导出时为空。原数据缺失，未将其补为零。','',
', '.join(x.split('/')[-1].split('.')[0] for x in manifest['warnings']),'',
'另见 migration-audit.md。MAG disruption 趋势仅缓存组合，Core Links 缺映射，部分小世界查询上游不可达。历史外链、旧统计和熵快照均保留，新版本只新增 OpenAlex 基础统计。']
Path('docs/chart-inventory.md').write_text('\n'.join(out)+'\n',encoding='utf8')
