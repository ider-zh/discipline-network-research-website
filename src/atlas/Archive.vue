<script setup lang="ts">
import { computed, defineAsyncComponent, provide } from "vue";
import { archiveKey, translated } from "./legacy/text";
import { type Language, translator, datasets } from "./catalog";
import { legacyCharts } from "./legacy";
import { chartHasNote } from "../notes";
const props = defineProps<{ slug: string; lang: Language }>();
provide(archiveKey, (s: string) => translated(s, props.lang));
const t = (s: string) => translator(props.lang)(s);
const entry = computed(() => legacyCharts.find((c) => c.id === props.slug)!);
const pages = {
  "wm-disruption": defineAsyncComponent(() => import("../views/WmDisruptionView.vue")),
  "mag-citation-network": defineAsyncComponent(() => import("../views/MagCitationNetworkView.vue")),
  "mag-disruption-structure": defineAsyncComponent(() => import("../views/MagDisruptionStructureView.vue")),
  "mag-subject-entropy": defineAsyncComponent(() => import("../views/MagSubjectEntropyView.vue")),
};
const snapshot = defineAsyncComponent(() => import("../views/SeriesSnapshotView.vue"));
const notes = defineAsyncComponent(() => import("../components/ChartNotes.vue"));
const view = computed(() => pages[props.slug as keyof typeof pages] || snapshot);
</script>
<template>
  <main class="archive">
    <div class="page-wrap">
      <RouterLink :to="'/' + lang + '/datasets/' + entry.dataset">{{
        t(datasets[entry.dataset])
      }}</RouterLink>
      / <a :href="entry.path">{{ t("原专题|Original chart|元の図表") }} ↗</a>
      <h1>{{ entry.title[lang] }}</h1>
      <p>{{ entry.description[lang] }}</p>
    </div>
    <component :is="view" :key="slug" />
    <component :is="notes" v-if="chartHasNote(entry.path)" :key="entry.path" :note-id="slug" />
  </main>
</template>
<style>
.archive .page-intro {
  display: none;
}
.archive .page-wrap {
  padding-top: 18px;
  padding-bottom: 0;
}
.archive h1 {
  font: 700 clamp(28px, 3vw, 44px) var(--serif);
  margin: 12px 0;
}
.archive {
  padding-bottom: 50px;
}
</style>
