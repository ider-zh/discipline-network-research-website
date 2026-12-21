<script setup lang="ts">
import { computed, ref } from "vue";
import { useRoute } from "vue-router";
import { directions, validKey, sizeUrl, useArchiveFile, type Direction, type HistorySeries } from "../data/openAlexHistory";
import OpenAlexHistorySeries from "./OpenAlexHistorySeries.vue";

const direction = ref<Direction>(validKey(useRoute().query.direction, directions, "In"));
const file = computed(() => sizeUrl(direction.value));
const { data, error, loading } = useArchiveFile<HistorySeries>(() => file.value);
</script>

<template>
  <OpenAlexHistorySeries
    v-model:direction="direction" label="节点数" source="结构熵历史快照 · 1900–2022 · 按方向统计"
    :file="file" :data="data" :error="error" :loading="loading"
  >
    <template #related="{ scope }">
      <RouterLink :to="{ path: '/charts/openalex-entropy', query: scope }">查看同学科结构熵 ↗</RouterLink>
    </template>
  </OpenAlexHistorySeries>
</template>