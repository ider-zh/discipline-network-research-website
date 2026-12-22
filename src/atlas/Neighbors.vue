<script setup lang="ts">
import { computed, ref, shallowRef, watch } from "vue";
import { translator, type Language } from "./catalog";
import { coverage, neighbors, overlaps, type NeighborRow } from "./degree";
import { exact, version, type Series } from "./series";
import type { Layer } from "../data/v2";

const props = defineProps<{
  lang: Language;
  layer: Layer;
  group: number;
  year: number;
  incoming: boolean;
  names: Map<number, string>;
  rows: Series[];
  lock: number | null;
}>();
const emit = defineEmits<{ year: [number]; direction: [number] }>();
const t = (text: string) => translator(props.lang)(text);
const at = computed(() => props.year - 1900);
const max = computed(() => props.names.size - 1);
const item = computed(() => props.rows.find((s) => s.n === props.lock) ?? props.rows[0]);
const count = computed(() => item.value.values[at.value]);
const ties = computed(() => overlaps(props.rows, at.value));
const dialog = ref<HTMLDialogElement>();
const opened = ref(false);
const chosen = ref(0);
const subject = computed(() => props.rows.find((s) => s.n === chosen.value) ?? item.value);
const data = shallowRef<NeighborRow[]>();
const retry = ref(0);
const failed = ref(false);
const path = computed(() => opened.value
  ? "/data/openalex/neighbors-" + version + "/" + props.group + "/" + subject.value.n + ".bin"
  : "");
watch([path, retry], async ([url], _, cleanup) => {
  data.value = undefined;
  failed.value = false;
  if (!url) return;
  const controller = new AbortController();
  cleanup(() => controller.abort());
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok || !response.body) throw Error("Missing neighbors");
    const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
    const { g, id, row } = await new Response(stream).json();
    if (controller.signal.aborted || path.value !== url) return;
    if (id !== subject.value.n || g !== props.group || row.length !== max.value)
      throw Error("Unexpected neighbor row");
    data.value = row;
  } catch {
    if (!controller.signal.aborted) failed.value = true;
  }
});
const list = computed(() => neighbors(data.value ?? [], props.incoming, at.value));
const degree = computed(() => subject.value.values[at.value]);
function open() {
  chosen.value = item.value.n;
  opened.value = true;
  dialog.value?.showModal();
}
function flow(label: number) {
  return {
    path: "/" + props.lang + "/charts/openalex/flows",
    query: {
      v: version, g: props.group, layer: props.layer, at: props.year,
      ref: subject.value.n, targets: label, field: props.incoming ? "reverse" : "forward",
    },
  };
}
</script>
<template>
  <div class="breadth">
    <div class="summary-line">
      <div>
        <span>{{ year }}{{ year === 2026 ? "*" : "" }} · {{ names.get(item.n) }}</span>
        <div class="ratio">
          <strong>{{ exact(count) }} / {{ max }}</strong>
          {{ t("连接覆盖率|Coverage|接続率") }} {{ coverage(count, max) }}
        </div>
      </div>
      <button class="inspect" @click="open">
        {{ t("查看邻居与次数|View citation counts|分野別の引用数") }} ↗
      </button>
    </div>
    <div v-if="ties.full > 1 || ties.year > 1" class="ties">
      <span v-if="ties.full > 1">
        {{ ties.full }} {{ t("条曲线全程重合|curves overlap across all years|系列が全期間で一致") }}
      </span>
      <span v-if="ties.year > 1 && (ties.full !== ties.year || ties.year !== rows.length)">
        {{ year }} · {{ ties.year }} {{ t("科在该年同值|disciplines tied this year|分野がこの年に同値") }}
      </span>
    </div>
    <dialog ref="dialog" aria-labelledby="neighbor-heading" @close="opened = false" @keydown.stop>
      <div class="bar">
        <h2 id="neighbor-heading">{{ t("邻居与引用次数|Neighbors and citations|相手分野と引用数") }}</h2>
        <button class="right" :aria-label="t('关闭|Close|閉じる')" @click="dialog?.close()">×</button>
      </div>
      <div class="bar">
        <select v-model="chosen" :aria-label="t('所选学科|Discipline|対象分野')">
          <option v-for="s in rows" :key="s.n" :value="s.n">{{ names.get(s.n) }}</option>
        </select>
        <select
          :value="incoming ? 0 : 1"
          :aria-label="t('引用方向|Citation direction|引用の向き')"
          @change="emit('direction', Number(($event.target as HTMLSelectElement).value))"
        >
          <option value="0">{{ t("入度 · 谁引用我|In · Who cites it|入次数・引用元") }}</option>
          <option value="1">{{ t("出度 · 我引用谁|Out · Whom it cites|出次数・引用先") }}</option>
        </select>
      </div>
      <label>
        <strong>{{ year }}{{ year === 2026 ? "*" : "" }}</strong>
        <input type="range" min="1900" max="2026" :value="year" @input="emit('year', Number(($event.target as HTMLInputElement).value))" />
      </label>
      <div class="bar">
        <b>{{ t(incoming ? "施引学科|Citing disciplines|引用元の分野" : "被引学科|Cited disciplines|引用先の分野") }} · {{ exact(degree) }} / {{ max }}</b>
        <span class="right">{{ t("累计引用次数|Cumulative citations|累積引用数") }}</span>
      </div>
      <p v-if="degree == null">{{ t("该年数据缺失|Missing data for this year|この年は欠測") }}</p>
      <p v-else-if="failed || (data && list.length !== degree)" role="alert">
        {{ t("名单暂不可用|List unavailable|一覧を取得できません") }}
        <button @click="retry++">{{ t("重试|Retry|再試行") }}</button>
      </p>
      <p v-else-if="!data" role="status">{{ t("正在读取名单…|Loading neighbors…|読み込み中…") }}</p>
      <p v-else-if="degree === 0">{{ t("尚无跨学科邻居|No neighbors yet|該当する分野なし") }}</p>
      <div v-else class="neighbors">
        <RouterLink v-for="r in list" :key="r.label" :to="flow(r.label)">
          <span>{{ names.get(r.label) }}</span><b>{{ exact(r.count) }} ↗</b>
        </RouterLink>
      </div>
      <p>{{ t("点击学科查看逐年引用。* 2026 年未完整。|Select a discipline for annual flows. * 2026 is partial.|分野を選ぶと年別の引用数を表示します。* 2026年は途中まで。") }}</p>
    </dialog>
  </div>
</template>
<style scoped>
.breadth { background: #edf4ee; padding: 10px 14px; margin: 4px 0 10px; color: #17433e; font-size: 14px; }
.summary-line, .ratio, .ties { display: flex; align-items: center; flex-wrap: wrap; gap: 3px 14px; }
.summary-line { justify-content: space-between; overflow-wrap: anywhere; }
.ratio strong { font: bold 26px/1.3 Georgia, serif; color: #00665b; }
.breadth .inspect { border-bottom: 1px solid; padding: 4px 0; font-weight: 600; }
.ties { margin-top: 5px; color: #873619; font-weight: 600; }
.breadth dialog label { margin-block: 15px; }
.neighbors { max-height: 48dvh; overflow: auto; margin-top: 8px; }
.neighbors a { display: flex; justify-content: space-between; align-items: baseline; gap: 14px; padding: 10px 4px; border-top: 1px solid var(--rule); color: var(--green); font-size: 16px; overflow-wrap: anywhere; }
.neighbors b { white-space: nowrap; font-variant-numeric: tabular-nums; }
@media (max-width: 600px) {
  .breadth { padding: 8px; }
  .ratio strong { font-size: 22px; }
  .breadth dialog { padding: 14px; }
}
</style>
