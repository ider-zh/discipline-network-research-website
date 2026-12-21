<script setup lang="ts">
import {
  computed,
  nextTick,
  defineAsyncComponent,
  onMounted,
  onUnmounted,
  ref,
  shallowRef,
  watch,
} from "vue";
import {
  auditMode,
  liveMode,
  interim,
  finalBfs,
  num,
  allowsNetwork,
  curves,
  isGlobal,
  layerNames,
  layerHelp,
  points,
  type Curve,
  type Network,
  type PointInfo,
  type Spec,
} from "../data/v2Charts";
import type { Label, Layer } from "../data/v2";
import { lower, binTitle } from "../data/v2Bands";
import { methods } from "../data/v2Methods";
import V2Plot from "./V2Plot.vue";

const V2Formula = defineAsyncComponent(() => import("./V2Formula.vue"));
const props = defineProps<{
  spec: Spec;
  axis: number[];
  g: number;
  layer: Layer;
  labels: Label[];
  types: string[];
  network: Network;
}>();
const method = computed(() => methods[props.spec.id]);
const unitFor = (key: string) =>
  ({ addedNodes: "部", addedEdges: "条", reach: "%", reachSE: "百分点" })[key] ?? props.spec.unit;
const host = ref<HTMLElement>();
const visible = ref(props.spec.id === "works");
let observer: IntersectionObserver | undefined;
onMounted(() => {
  observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        visible.value = true;
        observer?.disconnect();
      }
    },
    { rootMargin: "320px" },
  );
  observer.observe(host.value!);
});
onUnmounted(() => observer?.disconnect());
const palette = ["#05735e", "#bb4a19", "#3957a4", "#933969", "#7c6415", "#087490"];
const base = computed(() => {
  const s = props.spec;
  if (isGlobal(s) || s.source === "coverage") return curves(s, props.layer, props.labels);
  const initial = curves(s, props.layer, props.labels, props.labels[0], props.labels[1]);
  return allowsNetwork(s) ? [...curves(s, props.layer, props.labels), ...initial] : initial;
});
const active = ref<Curve[]>([]);
const shown = shallowRef<(PointInfo & { name: string; color: string; unit: string })[]>([]);
const pending = ref(false),
  error = ref("");
const menu = ref(false),
  pairRoot = ref<number>();
const available = computed(() => {
  if (!menu.value) return [];
  const list = props.labels;
  if (props.spec.source === "bands") {
    const a = list.find((l) => l.label === pairRoot.value);
    return lower.flatMap((_, i) =>
      ["in", "out"].map((d) => ({
        file: "bands/" + (a?.label ?? -1),
        key: d + "." + i,
        name: (a?.name ?? "作品全网") + " · " + (d === "in" ? "入度 " : "出度 ") + binTitle(i),
      })),
    );
  }
  if (props.spec.source === "types") {
    const a = list.find((l) => l.label === pairRoot.value);
    return props.types
      .filter((t) => !(props.g % 2) || (!!t.trim() && !/book/i.test(t)))
      .map((t) => ({
        file: "types/" + (a?.label ?? -1),
        key: t,
        name: (a?.name ?? "作品全网") + " · " + (t.trim() || "类型缺失"),
      }));
  }
  if (props.spec.source === "pair") {
    const a = list.find((l) => l.label === pairRoot.value);
    return a
      ? list
          .filter((b) => b.label !== a.label && matches(b.name + " " + b.id))
          .flatMap((b) => curves(props.spec, props.layer, list, a, b))
      : [];
  }
  return [
    ...(allowsNetwork(props.spec) ? curves(props.spec, props.layer, list) : []),
    ...list.flatMap((a) => curves(props.spec, props.layer, list, a)),
  ];
});
const id = (c: Curve) => [c.file, c.prefix, c.key].join("-");
const selected = (c: Curve) => active.value.some((v) => id(c) === id(v));
const legend = ref<Curve[]>([]);
const assigned = new Map<string, string>(),
  memo = new Map<string, Promise<PointInfo>>();
function color(c: Curve) {
  const k = id(c),
    i = assigned.size;
  if (!assigned.has(k)) assigned.set(k, palette[i] ?? "hsl(" + Math.round((i * 137.508) % 360) + " 63% 35%)");
  return assigned.get(k)!;
}
function read(c: Curve) {
  const k = id(c);
  if (!memo.has(k)) {
    const p = points(props.g, c, props.network);
    memo.set(k, p);
    p.catch(() => {
      if (memo.get(k) === p) memo.delete(k);
    });
  }
  return memo.get(k)!;
}
const added = (c: Curve) => legend.value.some((v) => id(v) === id(c));
const query = ref(""),
  selectingRoot = ref(false);
const search = ref<HTMLInputElement>(),
  menuTrigger = ref<HTMLButtonElement>();
const reference = computed(() => props.labels.find((l) => l.label === pairRoot.value));
const pair = computed(() => props.spec.source === "pair");
const scoped = computed(() => pair.value || ["types", "bands"].includes(props.spec.source));
const matches = (text: string) => text.toLocaleLowerCase().includes(query.value.trim().toLocaleLowerCase());
const roots = computed(() => props.labels.filter((l) => matches(l.name + " " + l.id)));
const filtered = computed(() =>
  pair.value ? available.value : available.value.filter((c) => matches(c.name)),
);
function openMenu(open: boolean) {
  menu.value = open;
  query.value = "";
  selectingRoot.value = false;
  nextTick(() => (open ? search.value : menuTrigger.value)?.focus());
}
function chooseRoot(a?: Label) {
  if (pair.value && a?.label !== pairRoot.value) {
    active.value = [];
    legend.value = [];
    memo.clear();
  }
  pairRoot.value = a?.label;
  selectingRoot.value = false;
  query.value = "";
  nextTick(() => search.value?.focus());
}
function membership(c: Curve) {
  if (added(c)) {
    legend.value = legend.value.filter((v) => id(v) !== id(c));
    active.value = active.value.filter((v) => id(v) !== id(c));
    memo.delete(id(c));
  } else {
    legend.value = [...legend.value, c];
    active.value = [...active.value, c];
  }
}
watch(
  base,
  (rows) => {
    memo.clear();
    assigned.clear();
    rows.forEach(color);
    active.value = rows;
    legend.value = rows;
    pairRoot.value = pair.value ? props.labels[0].label : undefined;
    menu.value = false;
  },
  { immediate: true },
);
function toggle(c: Curve) {
  active.value = selected(c) ? active.value.filter((v) => id(v) !== id(c)) : [...active.value, c];
}
watch(
  [visible, active, () => props.g],
  async (_, __, cleanup) => {
    let current = true;
    cleanup(() => {
      current = false;
    });
    shown.value = [];
    error.value = "";
    if (!visible.value) return;
    if (auditMode && props.spec.source === "bfs" && !interim && import.meta.env.VITE_V2_BFS !== "1") {
      pending.value = false;
      error.value = "年度作品 BFS 尚待单独核验，未载入试算或全期结果。";
      return;
    }
    pending.value = true;
    try {
      const rows = await Promise.all(
        active.value.map(async (c) => ({
          ...(await read(c)),
          name: c.name,
          unit: unitFor(c.key),
          color: color(c),
        })),
      );
      if (current) shown.value = rows;
    } catch {
      if (current) error.value = "所选曲线未通过读取检查。未补用其他年份或旧版数据。";
    } finally {
      if (current) pending.value = false;
    }
  },
  { immediate: true },
);
const example = computed(() => {
  const row = shown.value
    .slice()
    .reverse()
    .find((s) => s.values.some((v) => v !== null));
  if (!row)
    return error.value
      ? "当前暂无可展示的年度值，可展开下方算例。"
      : active.value.length
        ? "当前曲线暂无有效值，可展开下方算例。"
        : "请先选中一条曲线。";
  const i = row.values.reduce<number>((last, v, i) => (v === null ? last : i), -1);
  return (
    props.axis[i] + " 年 · " + row.name + " 为 " + num(row.values[i]) + " " + row.unit + "。" + row.notes[i]
  );
});
const missing = computed(() => shown.value.some((s) => s.values.includes(null)));
</script>

<template>
  <section
    :id="spec.id"
    ref="host"
    :tabindex="visible ? -1 : 0"
    class="trend"
    :aria-label="spec.title"
    @focusin="visible = true"
  >
    <header>
      <h2>{{ spec.title }}</h2>
      <span>{{
        isGlobal(spec) ? "作品全网" : allowsNetwork(spec) ? "全网及" + layerNames[layer] : layerNames[layer]
      }}
        · {{ spec.unit }}</span>
    </header>
    <div v-if="visible" class="split">
      <div class="plot">
        <div class="legend" role="group" :aria-label="spec.title + '图例'">
          <button
            v-for="c in legend"
            :key="id(c)"
            type="button"
            :aria-pressed="selected(c)"
            @click="toggle(c)"
          >
            <span
              :style="{
                background: color(c),
              }"
            ></span>
            {{ c.name }}
          </button>
          <button
            v-if="!isGlobal(spec) && spec.source !== 'coverage'"
            ref="menuTrigger"
            type="button"
            :aria-expanded="menu"
            @click="openMenu(!menu)"
          >
            {{ menu ? "收起图例" : spec.source === "pair" ? "更多学科对" : "更多图例" }}
          </button>
        </div>
        <div v-if="menu" class="chooser" @keydown.esc.prevent="openMenu(false)">
          <p v-if="scoped">
            {{ pair ? "参照学科" : "当前范围" }} · {{ reference?.name ?? "作品全网" }}
            <button
              type="button"
              class="change"
              @click="
                selectingRoot = !selectingRoot;
                query = '';
                search?.focus();
              "
            >
              {{ selectingRoot ? "返回曲线" : pair ? "更换参照" : "切换学科" }}
            </button>
          </p>
          <p v-if="pair && selectingRoot">更换参照会清空本图原有学科对。</p>
          <p v-else>可多选。再次选择可移除，图例可隐藏或恢复曲线。各科独立计数，不相加。</p>
          <input
            ref="search"
            v-model="query"
            type="search"
            :aria-label="spec.title + '图例搜索'"
            :placeholder="
              selectingRoot ? '搜索学科名称或 ID' : pair ? '搜索目标学科名称或 ID' : '搜索曲线或学科名称'
            "
          />
          <div class="more" role="group" :aria-label="selectingRoot ? '选择学科' : '选择曲线'">
            <template v-if="selectingRoot">
              <button v-if="!pair && matches('作品全网')" type="button" @click="chooseRoot()">
                作品全网
              </button>
              <button v-for="a in roots" :key="a.label" type="button" @click="chooseRoot(a)">
                {{ a.name }}
              </button>
            </template>
            <template v-else>
              <button
                v-for="c in filtered"
                :key="id(c)"
                :aria-pressed="added(c)"
                type="button"
                @click="membership(c)"
              >
                {{ added(c) ? "✓ " : "" }}{{ c.name }}
              </button>
              <p v-if="!filtered.length">没有匹配曲线。</p>
            </template>
          </div>
        </div>
        <p v-if="pending" role="status">读取所选序列…</p>
        <p v-else-if="error" role="alert">{{ error }}</p>
        <p v-else-if="!shown.length">请从图例中选择曲线。</p>
        <V2Plot v-else :series="shown" :title="spec.title" :axis="axis" :unit="spec.unit" />
        <p class="axis">
          {{ spec.source === "cd5" ? "发表年 · 1900–2020 · 五年窗口" : "年份 · 1900–2026 · * 2026 年未完整" }}
          · {{ spec.unit }}
        </p>
        <div v-if="finalBfs && spec.source === 'bfs'" class="warning">
          <b>探索性估计 · 请勿据相邻年份的小幅波动判断趋势</b>
          <p>
            四组共 508 个组年、25,120 个样本源。基准每年每组 48 源，46 个组年增至 64
            源。各年样本量与标准误见同年读数和明细。
          </p>
          <p v-if="spec.id === 'reach'">
            48 个组年的标准误超过 0.25 个百分点。独立重抽的最大差异为 1.188 个百分点（组 2，2024 年）。
          </p>
          <p v-else>462 个组年的标准误超过 0.25 跳。独立重抽的最大差异为 6.18 跳（组 0，1939 年）。</p>
          <p>
            0.25 仅用于分配增样算力。12 个复验年包含特选波动年份，比较的是两轮等量抽样，独立样本未并入主估计。
          </p>
        </div>
        <p v-if="interim && spec.source === 'bfs'" class="gap">
          临时试算 · 部分正度层未抽满 16 源。各年样本及零方差警告见下表。
        </p>
        <p v-if="missing" class="gap">缺测处断线，零值照常绘制。缺测原因见年度明细。</p>
        <details v-if="shown.length">
          <summary>
            {{ spec.source === "bfs" ? "年度分层样本与标准误" : "年度明细与缺测说明" }}
          </summary>
          <div class="rows" tabindex="0" :aria-label="spec.title + '明细'">
            <table>
              <thead>
                <tr>
                  <th>年份</th>
                  <th>图例与说明</th>
                  <th>{{ spec.unit }}</th>
                </tr>
              </thead>
              <tbody v-for="(y, i) in axis" :key="y">
                <tr v-for="row in shown" :key="row.name">
                  <td>{{ y }}</td>
                  <td>
                    {{ row.name }}
                    <small>{{ row.notes[i] }}</small>
                  </td>
                  <td>
                    {{ num(row.values[i])
                    }}{{ row.values[i] !== null && row.unit !== spec.unit ? " " + row.unit : "" }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </details>
      </div>
      <aside>
        <strong>如何读图</strong>
        <p>
          {{ g < 2 ? "含 XPAC" : "仅核心" }} · {{ g % 2 ? "排除图书类及缺失类型" : "不限类型" }} ·
          {{ liveMode ? "2026-10-14 快照" : auditMode ? "候选值，未验收" : "合成试算" }}
        </p>
        <p v-if="!isGlobal(spec)" class="scope">{{ layerNames[layer] }} · {{ layerHelp[layer] }}</p>
        <p class="meaning">{{ spec.meaning }}</p>
        <V2Formula :expression="spec.formula" />
        <p class="symbols">{{ spec.symbols }}</p>
        <details class="method">
          <summary>公式、分母与算例</summary>
          <p class="denominator">{{ method.denominator }}</p>
          <p class="missing"><b>缺测</b> {{ method.missing }}</p>
          <V2Formula v-for="eq in method.equations" :key="eq" :expression="eq" />
          <p v-for="note in method.notes" :key="note">{{ note }}</p>
          <p class="worked"><b>假设算例</b> {{ method.example }}</p>
          <V2Formula :expression="method.calculation" />
        </details>
        <p class="example">{{ example }}</p>
        <p>
          <b>局限</b>
          {{ spec.limit }}
        </p>
        <p v-if="spec.source === 'bfs'">
          逐年列出层号、样本量 /
          总体量及权重。权重为层内总体量除以样本量。零出度层无需抽样。方差贡献以比例平方或跳数平方计。零方差警告表示部分样本没有观察到变动，精度仍有限。
        </p>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.trend {
  scroll-margin-top: 82px;
  min-height: 472px;
  background: white;
  border: 1px solid var(--line);
  padding: clamp(14px, 2.3vw, 32px);
  margin: 22px 0;
}
header,
.legend {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 10px 18px;
}
header {
  justify-content: space-between;
  border-bottom: 1px solid #dce1de;
  padding-bottom: 18px;
  margin-bottom: 18px;
}
header span,
.axis {
  font-size: 13px;
  color: #536461;
}
h2 {
  font-size: clamp(19px, 2vw, 26px);
  margin: 0;
}
.split {
  display: grid;
  grid-template-columns: minmax(0, 1.9fr) minmax(0, 1fr);
  gap: clamp(18px, 3vw, 48px);
}
.plot,
aside {
  min-width: 0;
  overflow-wrap: anywhere;
}
.legend {
  gap: 6px;
}
button {
  font-size: 13px;
  border: 1px solid #d9dfdd;
  color: #1e4b44;
  padding: 9px 10px;
  background: white;
  cursor: pointer;
  border-radius: 3px;
  overflow-wrap: anywhere;
  max-width: 100%;
}
button span {
  display: inline-block;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  margin-right: 6px;
}
button[aria-pressed="false"] {
  color: #586363;
  text-decoration: line-through;
}
.more button[aria-pressed="false"] {
  text-decoration: none;
}
.more button[aria-pressed="true"],
button[aria-expanded="true"] {
  background: #e0f3ed;
}
.chooser {
  padding: 10px;
  margin-top: 10px;
  background: #f2f7f6;
  font-size: 13px;
}
.chooser p {
  margin: 3px 0 9px;
  line-height: 1.6;
}
.chooser input {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  padding: 10px;
  border: 1px solid #829b95;
  border-radius: 3px;
  font-size: 16px;
}
.chooser .change {
  margin-left: 6px;
}
.more,
.rows {
  max-height: 300px;
  overflow: auto;
  margin-top: 10px;
}
.more {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 5px;
}
aside {
  font-size: 14px;
  color: #405052;
  line-height: 1.7;
}
aside p {
  margin: 6px 0 12px;
}
aside strong,
summary {
  color: #08624f;
}
.method {
  border-block: 1px solid #dce1de;
  margin: 12px 0;
  padding: 3px 0;
}
.method[open] summary {
  font-weight: 700;
}
.method[open] .worked {
  padding-top: 8px;
  border-top: 1px dotted #a9c5bc;
}
.scope {
  color: #405b55;
  font-size: 13px;
}
.example {
  padding: 10px 12px;
  background: #edf6f1;
}
summary {
  cursor: pointer;
  font-size: 14px;
  padding: 8px 0;
}
.warning {
  font-size: 14px;
  line-height: 1.65;
  color: #724115;
  background: #fff7e8;
  padding: 12px;
  margin: 10px 0;
  border-left: 3px solid #ad701e;
}
.warning p {
  margin: 6px 0 0;
}
.gap {
  color: #88500d;
  font-size: 13px;
}
table {
  table-layout: fixed;
  width: 100%;
  font-size: 13px;
  border-collapse: collapse;
}
th,
td {
  text-align: left;
  padding: 6px 3px;
  border-bottom: 1px solid var(--line);
  vertical-align: top;
}
th:first-child {
  width: 43px;
}
th:last-child {
  width: 30%;
}
small {
  display: block;
  color: #546566;
  line-height: 1.55;
}
@media (max-width: 900px) {
  .split {
    display: block;
  }
  aside {
    border-top: 1px solid var(--line);
    padding-top: 16px;
    margin-top: 18px;
  }
}
</style>
