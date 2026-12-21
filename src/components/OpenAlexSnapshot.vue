<script setup lang="ts">
import { computed, ref, shallowRef, watch } from "vue";
import type { EChartsCoreOption } from "echarts/core";
import ChartPanel from "./ChartPanel.vue";
import { loadJson } from "../data";
import { base, layers, fmt, partners, summary, type Distribution, type Network, type Summary, type Layer } from "../data/openAlex";

const mode = ref<"annual" | "degree" | "discipline">("annual");
const layer = ref<Layer>("f");
const focus = ref(0);
const inbound = ref(false);
const degree = ref("in");
const raw = ref(false);
const metric = ref(1);
const annualNames = ["年份", "作品", "引用", "非孤立作品", "非图书作品", "非图书间引用", "内部原始引用"];
const data = shallowRef<Summary>();
const annual = shallowRef<number[][]>([]);
const hist = shallowRef<Distribution>({});
const network = shallowRef<Network>();
const error = ref("");
const loading = ref(true);
const source = computed(() => base + (mode.value === "discipline" ? layer.value : mode.value) + ".json");

watch(source, async (url, _, onCleanup) => {
  let current = true;
  onCleanup(() => { current = false; });
  error.value = "";
  loading.value = true;
  network.value = undefined;
  try {
    const [meta, result] = await Promise.all([summary(), loadJson<unknown>(url)]);
    if (!current) return;
    data.value = meta;
    if (mode.value === "annual") annual.value = (result as number[][]).filter(row => row[0] <= 2026);
    else if (mode.value === "degree") hist.value = result as Distribution;
    else {
      network.value = result as Network;
      focus.value = network.value.rows[0][0];
    }
  } catch (reason) {
    if (current) error.value = reason instanceof Error ? reason.message : "读取失败";
  } finally {
    if (current) loading.value = false;
  }
}, { immediate: true });

const selected = computed(() => network.value?.rows.find(row => row[0] === focus.value));
const meta = computed(() => data.value?.layers[layer.value]);
const option = computed<EChartsCoreOption>(() => {
  const common = {
    tooltip: { trigger: "axis", confine: true },
    grid: { left: 18, right: 24, bottom: 66, top: 42, containLabel: true },
    color: ["#097864"],
  };
  if (mode.value === "discipline" && network.value) {
    const top = partners(network.value, focus.value, inbound.value).slice(0, 14);
    return {
      ...common,
      color: [inbound.value ? "#405ab3" : "#097864"],
      yAxis: { type: "category", inverse: true, data: top.map(row => row.name), axisLabel: { width: 120, overflow: "truncate", interval: 0 } },
      xAxis: { type: "value", axisLabel: { formatter: (n: number) => Intl.NumberFormat("zh-CN", { notation: "compact" }).format(n) } },
      series: [{ type: "bar", data: top.map(row => row.weight), barMaxWidth: 22 }],
    };
  }
  if (mode.value === "degree") {
    const buckets = hist.value[(raw.value ? "raw_" : "") + degree.value] ?? [];
    return {
      ...common,
      xAxis: { type: "category", data: buckets.map(([x]) => x < 2 ? String(x) : x + "–" + (2 * x - 1)), axisLabel: { rotate: 35 } },
      yAxis: { type: "log", min: 1 },
      series: [{ type: "bar", data: buckets.map(row => row[1]), barMinHeight: 2 }],
    };
  }
  return {
    ...common,
    xAxis: { type: "category", data: annual.value.map(row => String(row[0])), boundaryGap: false },
    yAxis: { type: "value" },
    dataZoom: [{ type: "inside" }, { type: "slider", bottom: 10, height: 20 }],
    series: [{ name: annualNames[metric.value], type: "line", showSymbol: false, areaStyle: { opacity: 0.09 }, data: annual.value.map(row => row[metric.value]) }],
  };
});
</script>

<template>
  <div>
    <dl v-if="data" class="totals">
      <div v-for="(label, key) in {nodes:'作品总数', edges:'有效引用', isolated:'孤立作品'}" :key="key">
        <dt>{{ label }}</dt><dd>{{ fmt(data.stats[key]) }}</dd>
      </div>
    </dl>
    <ChartPanel :key="mode" :option="option" :loading="loading" :error="error" source="OpenAlex Parquet · 20261014-v1">
      <template #controls>
        <label class="control"><span>统计对象</span>
          <select v-model="mode"><option value="annual">作品 · 累计增长</option><option value="degree">作品 · 度分布</option><option value="discipline">学科 · 引用流向</option></select>
        </label>
        <label v-if="mode === 'annual'" class="control"><span>指标</span>
          <select v-model="metric"><option v-for="(name, i) in annualNames.slice(1)" :key="name" :value="i+1">{{ name }}</option></select>
        </label>
        <template v-else-if="mode === 'degree'">
          <label class="control"><span>度</span><select v-model="degree"><option value="in">入度 · 被引</option><option value="out">出度 · 引用</option><option value="total">总度</option></select></label>
          <label class="toggle"><input v-model="raw" type="checkbox" /> 保留重复和自环</label>
        </template>
        <template v-else>
          <label class="control"><span>分类层级</span><select v-model="layer"><option v-for="(name, key) in layers" :key="key" :value="key">{{ name }}</option></select></label>
          <label class="control"><span>学科</span><select v-model="focus"><option v-for="row in network?.rows" :key="row[0]" :value="row[0]">{{ row[1] }}</option></select></label>
          <label class="control"><span>外部引用前 14 名</span><select v-model="inbound"><option :value="false">该学科引用了谁</option><option :value="true">谁引用了该学科</option></select></label>
        </template>
      </template>
    </ChartPanel>
    <section v-if="data" class="method">
      <template v-if="mode === 'discipline' && meta && selected">
        <h2>{{ selected[1] }}</h2>
        <p>{{ fmt(selected[2]) }} 部作品 · 入度 {{ selected[3] }} · 出度 {{ selected[4] }} · 外部被引 {{ fmt(selected[5]) }} · 外部引用 {{ fmt(selected[6]) }} · 内引 {{ fmt(selected[7]) }}</p>
        <p>本层 {{ meta.observed }} / {{ meta.labels }} 个学科有作品，覆盖 {{ fmt(meta.covered) }} 部（{{ (100 * meta.covered / data.stats.nodes).toFixed(2) }}%）。每部作品在本层按标签去重，每条引用对两端的每组标签各计一次。入出度只计不同外部学科，图中按引用次数排序。</p>
        <p>Concepts 采用分数大于零的直接标签。Topics 使用全部主题的 Field 或 Subfield，跳过 Domain。</p>
      </template>
      <p v-else-if="mode === 'annual'">按发表年累计至 2026 年，引用在两端都发表后计入。全网另含 {{ fmt(data.quality.year_missing) }} 部缺年份作品和 {{ fmt(data.quality.future_year) }} 部未来年份作品。非图书仅排除 book 和空类型。2026 年仅含快照时已有的数据。</p>
      <p v-else>横轴按度数分组，零度单列，其余区间按二倍递增。纵轴为作品数，使用对数刻度。总度等于入度与出度之和。</p>
      <p>引用方向为引用作品 → 被引作品。原始 {{ fmt(data.stats.raw) }} 条，缺少端点或无效 {{ fmt(data.stats.missing + data.stats.invalid) }} 条。有效引用再剔除自环 {{ fmt(data.stats.self) }} 条和重复 {{ fmt(data.stats.repeated) }} 条。</p>
      <a :href="source" download>下载当前数据 JSON ↓</a>
    </section>
  </div>
</template>

<style scoped>
.totals { display:grid; grid-template-columns:repeat(3,1fr); gap:18px; margin:0 0 30px; border-top:2px solid #097864; padding-top:18px }
dt { color:#606974; font-size:14px }
dd { margin:6px 0 0; font:500 clamp(24px,3.6vw,54px)/1.15 Georgia,serif; font-variant-numeric:tabular-nums; letter-spacing:-.035em }
.method { line-height:1.8; max-width:88ch; margin-top:26px; color:#444c56 }
.method a { color:#076c5a; margin-right:22px; display:inline-block; border-bottom:1px solid }
select { max-width:320px; text-overflow:ellipsis }
@media(max-width:760px) {
  .totals { grid-template-columns:1fr; gap:10px }
  .totals div { display:flex; justify-content:space-between; align-items:baseline }
  .control { min-width:0; width:100% }
  select { max-width:100% }
}
</style>
