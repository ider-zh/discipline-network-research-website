<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch, onMounted, onUnmounted, nextTick } from "vue";
import { useRoute, useRouter } from "vue-router";
import NetworkGuide from "./NetworkGuide.vue";
import { Search, ArrowUpRight } from "lucide-vue-next";
import {
  languages,
  type Language,
  metrics,
  datasets,
  topics,
  headings,
  search,
  translator,
} from "./catalog";
import { legacyCharts } from "./legacy";
import { archived } from "./catalog";
const Archive = defineAsyncComponent(() => import("./Archive.vue"));
const legacy = computed(() => legacyCharts.find((c) => c.id === route.params.slug && archived(c.dataset)));
const Landing = defineAsyncComponent(() => import("./landing/Landing.vue"));
const Reader = defineAsyncComponent(() => import("./Reader.vue"));
const route = useRoute(),
  router = useRouter();
const lang = computed(() => route.params.lang as Language);
const t = (s: string) => translator(lang.value)(s);
const base = computed(() => "/" + lang.value);
const page = computed(() => route.path.split("/")[2] || "");
const idx = computed(() => languages.indexOf(lang.value));
const metric = computed(() => metrics.find((m) => m.id === route.params.metric));
const query = computed(() => String(route.query.q || ""));
const dataset = computed(() => String(route.params.dataset || route.query.dataset || ""));
const topic = computed(() => String(route.params.topic || route.query.topic || ""));
const results = computed(() => search(lang.value, query.value, dataset.value, topic.value));
const field = ref<HTMLInputElement>();
const nav = ["数据集|Datasets|データセット", "研究主题|Topics|研究テーマ", "搜索|Search|検索"];
const section = computed(() => (page.value === "datasets" ? 0 : page.value === "topics" ? 1 : 2));
const title = computed(
  () =>
    legacy.value?.title[lang.value] ||
    metric.value?.titles[idx.value] ||
    t(datasets[dataset.value] || headings[topics.indexOf(topic.value)] || nav[section.value]),
);
function update(k: string, e: Event) {
  router.replace({ query: { ...route.query, [k]: (e.target as HTMLInputElement).value || undefined } });
}
function key(e: KeyboardEvent) {
  if (
    e.key === "/" &&
    !e.ctrlKey &&
    !e.metaKey &&
    !(e.target as HTMLElement)?.closest("input,textarea,select,dialog") &&
    !document.querySelector("dialog[open]")
  ) {
    e.preventDefault();
    router.push(base.value + "/search").then(() => nextTick(() => field.value?.focus()));
  }
}
onMounted(() => window.addEventListener("keydown", key));
onUnmounted(() => window.removeEventListener("keydown", key));
watch(
  () => route.fullPath,
  () => {
    if (!route.meta.atlas) return;
    document.documentElement.lang = lang.value;
    document.title = (page.value ? title.value + " · " : "") + "Discipline Atlas";
  },
  { immediate: true },
);
</script>
<template>
  <div class="atlas">
    <header class="mast">
      <RouterLink class="brandmark" :to="base + '/'"><svg viewBox="0 0 46 44" width="39" aria-hidden="true">
        <g fill="none" stroke="#006b62" stroke-width="1.7">
          <ellipse cx="22" cy="22" rx="20" ry="18" />
          <ellipse cx="22" cy="22" rx="12" ry="18" />
          <ellipse cx="22" cy="22" rx="20" ry="7" />
          <path d="M22 4V40M3 22H42" />
        </g>
        <circle cx="33" cy="14" r="4.5" fill="#b44821" stroke="#fffef9" /></svg>Discipline Atlas</RouterLink>
      <nav>
        <RouterLink
          v-for="(k, i) in ['datasets', 'topics', 'search']"
          :key="k"
          :to="base + '/' + k"
          :class="{ active: page === k }"
        ><Search v-if="i === 2" :size="16" />{{ t(nav[i]) }}<kbd v-if="i === 2">/</kbd></RouterLink>
      </nav>
      <div class="languages">
        <RouterLink
          v-for="(code, i) in languages"
          :key="code"
          :to="{
            path: route.path.replace(/^\/(zh|en|ja)/, '/' + code),
            query: route.query,
            hash: route.hash,
          }"
          :lang="code"
          :class="{ active: lang === code }"
        >{{ ["中文", "EN", "日本語"][i] }}</RouterLink>
      </div>
    </header>
    <Landing v-if="!page" :lang="lang" />
    <Archive v-else-if="legacy" :slug="legacy.id" :lang="lang" />
    <Reader v-else-if="metric" :metric="metric" :lang="lang" />
    <main v-else class="directory">
      <div class="folio">DISCIPLINE ATLAS / {{ t("指标目录|Indicator index|指標一覧") }}</div>
      <h1>{{ page === "charts" ? t("指标未找到|Unknown indicator|指標がありません") : title }}</h1>
      <NetworkGuide v-if="dataset === 'openalex' && page === 'datasets'" :lang="lang" />
      <template v-if="route.params.version">
        <h2>{{ route.params.version }}</h2>
        <p v-if="route.params.version === '20261014-v2-rc2d8'">
          {{
            t(
              "2026 年 10 月 14 日快照。1900–2026 年累计截面，末年未完整。CD5 覆盖至 2020 年。四种作品口径，581 个学科标签。|Snapshot of 14 October 2026. Annual graphs from 1900 to partial 2026. CD5 through 2020. Four work populations and 581 labels.|2026年10月14日のスナップショット。1900年から2026年途中まで、CD5は2020年まで。4条件、581ラベル。",
            )
          }}
        </p>
        <p v-else>{{ t("版本不可用|Unavailable version|利用できない版") }}</p>
        <a href="/data/openalex/20261014-v2-rc2d8/version.json">20261014-v2-rc2d8 · SHA-256 ↗</a>
        <a href="/data/openalex/precision-rc2/manifest.json">CSV · SHA-256 ↗</a>
        <a href="/charts/openalex-foundations">OpenAlex V1 ↗</a>
      </template>
      <template v-else>
        <div v-if="section === 2" class="fields">
          <input
            ref="field"
            type="search"
            :aria-label="t(nav[2])"
            :value="query"
            placeholder="GD · CD5 · entropy · 跨学科 · 分野間"
            @input="update('q', $event)"
          />
          <select :value="dataset" :aria-label="t(nav[0])" @change="update('dataset', $event)">
            <option value="">{{ t("全部数据集|All datasets|全データセット") }}</option>
            <option v-for="(v, k) of datasets" :key="k" :value="k">{{ t(v) }}</option>
          </select>
          <select :value="topic" :aria-label="t(nav[1])" @change="update('topic', $event)">
            <option value="">{{ t("全部主题|All topics|全テーマ") }}</option>
            <option v-for="(v, k) in topics" :key="k" :value="v">{{ t(headings[k]) }}</option>
          </select>
        </div>
        <div v-else class="shelf">
          <RouterLink :to="base + '/' + page">{{ t("全部|All|すべて") }}</RouterLink>
          <RouterLink
            v-for="k in section === 0 ? Object.keys(datasets) : topics"
            :key="k"
            :to="base + '/' + page + '/' + k"
            :class="{ current: dataset === k || topic === k }"
          >{{ t(datasets[k] || headings[topics.indexOf(k)]) }}</RouterLink>
        </div>
        <div v-if="dataset === 'openalex'" class="shelf">
          <RouterLink :to="base + '/charts/openalex/normalized'">{{ t("10 科同图比较|Compare 10 disciplines|10分野を比較") }} →</RouterLink><a href="/charts/openalex-v2">{{ t("连续阅读全部 20 图|Read all 20 charts|20図の連続表示") }}</a>
        </div>
        <div class="count" role="status">
          {{ results.length }} {{ t("项结果|results|件") }}
          <RouterLink v-if="!results.length" :to="base + '/search'">{{
            t("清除条件|Clear filters|条件を解除")
          }}</RouterLink><RouterLink
            v-if="dataset === 'openalex'"
            :to="base + '/datasets/openalex/releases/20261014-v2-rc2d8'"
          >V2 · 2026.10.14 ↗</RouterLink>
        </div>
        <RouterLink v-for="m in results" :key="m.path" class="result" :to="m.path"><span>{{ t(datasets[m.dataset] || m.dataset)
                                                                                   }}<small>{{ m.year || t("既有专题|Archive|既存の研究") }}</small></span>
          <section>
            <h2>{{ m.name }}</h2>
            {{ m.note }}
          </section>
          <ArrowUpRight /></RouterLink>
      </template>
    </main>
    <footer class="end">
      <span>Discipline Atlas · OpenAlex 2026.10.14</span><a href="/charts">{{ t("原图表库|Original catalogue|従来の一覧") }} ↗</a>
    </footer>
  </div>
</template>
<style src="./atlas.css"></style>
