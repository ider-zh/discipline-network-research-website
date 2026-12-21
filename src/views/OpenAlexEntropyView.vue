<script setup lang="ts">
import { computed, ref } from "vue";
import { useRoute } from "vue-router";
import PageIntro from "../components/PageIntro.vue";
import OpenAlexHistorySeries from "../components/OpenAlexHistorySeries.vue";
import { operators, operatorUrl, type Operator } from "../data/openAlexEntropy";
import { directions, foundationPath, validKey, sizeUrl, useArchiveFile, type Direction, type HistorySeries } from "../data/openAlexHistory";

const query = useRoute().query;
const direction = ref<Direction>(validKey(query.direction, directions, "In"));
const metric = ref<Operator>(validKey(query.metric, operators, "structure"));
const file = computed(() => operatorUrl(metric.value, direction.value));
const { data, loading, error } = useArchiveFile<HistorySeries>(() => file.value);
const sizes = useArchiveFile<HistorySeries>(() => metric.value === "degree" ? undefined : sizeUrl(direction.value));
const sizeStatus = computed(() => {
  if (sizes.loading.value) return "正在读取同年节点数…";
  if (sizes.error.value) return "同源节点数暂时不可用，熵值仍可查询。";
  return "";
});
</script>

<template>
  <div class="page-wrap">
    <PageIntro
      eyebrow="OpenAlex · Complexity / 1900–2022" title="Network Entropy"
      description="按学科与网络方向比较历史熵值。结构熵与标准结构熵沿用原始计算结果，可在图下查阅同年、同方向的节点数。"
    />
    <OpenAlexHistorySeries
      v-model:direction="direction" :label="operators[metric]" :file="file"
      :source="metric === 'degree' ? 'degreeEntropy · 1900–2022' : 'structEntropy · 1900–2022'"
      :data="data" :error="error" :loading="loading" :sizes="sizes.data.value" :size-status="sizeStatus"
    >
      <template #metric>
        <label class="control"><span>熵指标</span>
          <select v-model="metric"><option v-for="(label, key) in operators" :key="key" :value="key">{{ label }}</option></select>
        </label>
      </template>
      <template #related="{ scope }">
        <RouterLink v-if="metric !== 'degree'" :to="{ path: foundationPath, query: { view: 'size', ...scope } }">查看同学科节点数趋势 ↗</RouterLink>
      </template>
    </OpenAlexHistorySeries>
    <p v-if="metric === 'degree'" class="scope">度分布熵覆盖 38 个学科。该快照未提供节点数，无法从结构熵快照推定。</p>
    <p v-else class="scope">结构熵快照覆盖 25 个学科。节点数来自对应方向的原始记录，学科间可能重叠，不能相加为全网作品数。</p>
  </div>
</template>

<style scoped>
.scope { max-width:960px; margin:24px auto; font-size:14px; line-height:1.8; color:#566372 }
</style>