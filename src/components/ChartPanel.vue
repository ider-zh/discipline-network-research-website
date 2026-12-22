<script setup lang="ts">
import { useArchiveText } from "../atlas/legacy/text";
const tr=useArchiveText();
import { AlertCircle, Database, LoaderCircle } from "lucide-vue-next";
import type { ECBasicOption } from "echarts/types/dist/shared";
import VChart from "vue-echarts";
import "../echarts";

// Axis labels are rendered on canvas, so they do not inherit CSS sizes.
const axisTheme = {
  axisLabel: { fontSize: 14, hideOverlap: true },
  nameTextStyle: { fontSize: 14 },
};
const readingTheme = {
  textStyle: { fontSize: 14 },
  categoryAxis: axisTheme, valueAxis: axisTheme, logAxis: axisTheme, timeAxis: axisTheme,
  legend: { textStyle: { fontSize: 14 }, pageTextStyle: { fontSize: 14 }, right: 112 },
  tooltip: { confine: true, textStyle: { fontSize: 14 } },
  dataZoom: { textStyle: { fontSize: 14 } },
};
defineProps<{
  option?: ECBasicOption;
  loading?: boolean;
  error?: string;
  source: string;
  tall?: boolean;
}>();

defineEmits<{ chartClick: [event: unknown] }>();
</script>

<template>
  <section class="chart-panel">
    <div v-if="$slots.controls" class="chart-controls"><slot name="controls" /></div>
    <div :class="['chart-stage', { tall }]">
      <div v-if="loading" class="chart-state"><LoaderCircle class="spin" /> {{ tr('正在读取静态数据') }}</div>
      <div v-else-if="error" class="chart-state error"><AlertCircle /> {{ error }}</div>
      <div v-else-if="$slots.default" class="chart-content"><slot /></div>
      <VChart v-else-if="option" class="chart" :theme="readingTheme" :option="option" autoresize @click="$emit('chartClick', $event)" />
    </div>
    <div class="chart-source"><Database :size="14" /> {{ tr('数据源') }} · {{ source }} · {{ tr('构建期静态快照') }}</div>
  </section>
</template>
