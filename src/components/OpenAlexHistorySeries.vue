<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { historyLineOption } from "./openAlexHistoryChart";
import { fmt } from "../data/openAlex";
import { availableSubjects, directions, nodeCount, type Direction, type HistorySeries } from "../data/openAlexHistory";
import ChartPanel from "./ChartPanel.vue";
import SubjectTags from "./SubjectTags.vue";

const props = defineProps<{
  label: string;
  source: string;
  file: string;
  data?: HistorySeries;
  loading: boolean;
  error: string;
  sizes?: HistorySeries;
  sizeStatus?: string;
}>();
const direction = defineModel<Direction>("direction", { required: true });
const query = useRoute().query;
const subjects = ref([query.subject].flat().filter((s): s is string => typeof s === "string"));
const options = computed(() => Object.keys(props.data?.series ?? {}));
const year = ref(Number(query.year) || 2022);
const omitted = ref<string[]>([]);
watch(() => props.data, (data) => {
  if (!data) return;
  const selected = availableSubjects(subjects.value, options.value);
  omitted.value = subjects.value.filter(s => !options.value.includes(s));
  subjects.value = selected;
  if (!data.years.includes(year.value)) year.value = data.years[data.years.length - 1];
}, { immediate: true });

const option = computed(() => {
  const dataset = props.data;
  if (!dataset) return;
  return historyLineOption(dataset.years, subjects.value.map(name => ({ name, data: dataset.series[name] })), props.label);
});
const readings = computed(() => {
  const data = props.data;
  if (!data) return [];
  const i = data.years.indexOf(year.value);
  return subjects.value.map(subject => ({
    subject, value: data.series[subject][i],
    nodes: nodeCount(props.sizes, subject, year.value),
  }));
});
</script>

<template>
  <ChartPanel :option="option" :loading="loading" :error="error" :source="source">
    <template #controls>
      <slot name="metric" />
      <label class="control"><span>网络方向</span>
        <select v-model="direction"><option v-for="(labelText, key) in directions" :key="key" :value="key">{{ labelText }}</option></select>
      </label>
      <div v-if="data" class="control grow">
        <span>学科 · {{ options.length }} 项可选</span>
        <SubjectTags v-model="subjects" :options="options" @update:model-value="omitted = []" />
      </div>
      <p v-if="omitted.length && data" role="status">当前指标缺少 {{ omitted.join("、") }} 的记录。当前显示 {{ subjects.join("、") }}。</p>
    </template>
  </ChartPanel>
  <section v-if="data" class="readings">
    <div class="headline">
      <h2>年度读数 · {{ directions[direction] }}</h2>
      <label>年份
        <select v-model="year">
          <option v-for="y in data.years" :key="y" :value="y">{{ y }}</option>
        </select>
      </label>
    </div>
    <table>
      <thead><tr><th>学科</th><th>{{ label }}</th><th v-if="sizes || sizeStatus">同年节点数</th></tr></thead>
      <tbody>
        <tr v-for="row in readings" :key="row.subject">
          <th scope="row">{{ row.subject }}</th>
          <td>{{ Number.isInteger(row.value) ? fmt(row.value) : row.value.toFixed(6) }}</td>
          <td v-if="sizes || sizeStatus">{{ row.nodes === undefined ? "—" : fmt(row.nodes) }}</td>
        </tr>
      </tbody>
    </table>
    <p v-if="sizeStatus" role="status">{{ sizeStatus }}</p>
    <div class="actions">
      <a :href="file" download>下载{{ label }}原精度序列 ↓</a>
      <slot name="related" :scope="{ direction, subject: subjects, year }" />
    </div>
  </section>
</template>

<style scoped>
.readings { max-width:960px; margin:36px auto 0; color:#263844 }
.headline,.actions { display:flex; justify-content:space-between; flex-wrap:wrap; gap:12px; align-items:baseline }
h2 { font-size:20px; margin:0 }
select { background:var(--paper); color:var(--ink); border:1px solid var(--line); padding:8px; border-radius:4px }
table { width:100%; border-collapse:collapse; margin:16px 0; font-size:15px; font-variant-numeric:tabular-nums }
th,td { border-bottom:1px solid var(--line); padding:13px 0 13px 10px; text-align:right }
th:first-child { text-align:left; padding-left:0; overflow-wrap:anywhere }
thead { border-top:2px solid #087865; color:#526171; font-size:13px }
.actions { font-size:14px; color:#076c5a }
.actions :deep(a) { border-bottom:1px solid }
p { margin:0; color:#795014; font-size:14px }
@media(max-width:620px) {
  table { font-size:13px }
  th,td { padding-left:6px }
  h2 { font-size:17px }
  .control.grow { min-width:0; width:100%; flex:auto }
}
</style>