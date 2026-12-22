<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";
import PageIntro from "../components/PageIntro.vue";
import OpenAlexGrowth from "../components/OpenAlexGrowth.vue";
import OpenAlexSubjectSize from "../components/OpenAlexSubjectSize.vue";
import OpenAlexSnapshot from "../components/OpenAlexSnapshot.vue";
import { foundationPath, validKey } from "../data/openAlexHistory";

const route = useRoute();
const tabs = { current: "全网与学科", growth: "历史增长", size: "历史学科节点数" };
const view = computed(() => validKey(route.query.view, tabs, "current"));
const snapshots = {
  current: "2026-10-14 / v1",
  growth: "历史年度汇总 / 1900–2022",
  size: "结构熵快照 / 1900–2022",
};
const descriptions = {
  current: "从作品的参考文献出发，查看全网增长、引用分布与各学科之间的联系。",
  growth: "查看旧库逐年汇总的节点、引用边和学科数量。每条曲线独立保留原始时间范围。",
  size: "查看结构熵计算时记录的网络规模。同一学科在入度、出度和无向网络中的节点数可能不同。",
};
</script>

<template>
  <div class="page-wrap">
    <PageIntro :eyebrow="'OpenAlex · ' + snapshots[view]" title="基础统计" :description="descriptions[view]" />
    <nav class="snapshots" aria-label="统计口径">
      <RouterLink
        v-for="(label, key) in tabs" :key="key"
        :to="{ path: foundationPath, query: key === 'current' ? {} : { view: key } }"
        :class="{ selected: view === key }" :aria-current="view === key ? 'page' : undefined"
      >{{ label }}</RouterLink>
      <RouterLink to="/charts/openalex-v2">V2 年度比较 →</RouterLink>
    </nav>
    <OpenAlexSnapshot v-if="view === 'current'" />
    <OpenAlexGrowth v-else-if="view === 'growth'" :key="route.fullPath" />
    <OpenAlexSubjectSize v-else :key="route.fullPath" />
  </div>
</template>

<style scoped>
.snapshots { display:flex; flex-wrap:wrap; gap:clamp(14px,3vw,44px); border-bottom:1px solid #d2d7d5; margin-bottom:28px }
.snapshots a { padding:8px 0 12px; border-bottom:3px solid transparent; color:#59636a; font-weight:600; text-decoration:none }
.snapshots .selected { color:#076c5a; border-color:currentColor }
@media(max-width:500px) { .snapshots a { font-size:14px } }
</style>