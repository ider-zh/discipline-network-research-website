<script setup lang="ts">
import { computed, ref } from "vue";
import { useRoute } from "vue-router";
import { historyLineOption } from "./openAlexHistoryChart";
import { fmt } from "../data/openAlex";
import { growthLabels, growthUrl, useArchiveFile, validKey, type Growth, type GrowthKey } from "../data/openAlexHistory";
import ChartPanel from "./ChartPanel.vue";

const route = useRoute();
const key = ref<GrowthKey>(validKey(route.query.type ?? route.query.metric, growthLabels, "node"));
const { data, loading, error } = useArchiveFile<Growth>(() => growthUrl);
const series = computed(() => data.value?.[key.value]);
const option = computed(() => {
  const row = series.value;
  if (!row) return;
  const name = growthLabels[key.value];
  return historyLineOption(row.years, [{ name, data: row.values }], "");
});
</script>

<template>
  <ChartPanel :option="option" :loading="loading" :error="error" source="openAlex_nobook_notypenull · 历史年度汇总">
    <template #controls>
      <label class="control"><span>历史增长指标</span>
        <select v-model="key">
          <option v-for="(label, value) in growthLabels" :key="value" :value="value">{{ label }}</option>
        </select>
      </label>
      <div v-if="series" class="endpoint" aria-live="polite">
        <span>{{ series.years[0] }}–{{ series.years.at(-1) }} · 末年{{ growthLabels[key] }}</span>
        <strong>{{ fmt(series.values[series.values.length - 1]) }}</strong>
      </div>
    </template>
  </ChartPanel>
  <p>节点和引用边从 1900 年起记录，学科数从 1901 年起记录。年增量保留原始首值。旧库的类型过滤和学科定义尚未核实，不能直接接续 2026 年快照。</p>
  <a :href="growthUrl" download>下载六项历史序列 ↓</a>
</template>

<style scoped>
.endpoint { display:flex; align-items:baseline; flex-wrap:wrap; gap:6px 16px; margin-left:auto; color:#525e6b; font-size:14px }
.endpoint strong { color:#087865; font:30px Georgia,serif }
p { max-width:80ch; line-height:1.8 }
a { color:#076c5a }
</style>