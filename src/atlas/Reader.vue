<script setup lang="ts">
import { ref, computed, watch, nextTick, shallowRef, onMounted, onUnmounted } from "vue";
import { useRoute, useRouter } from "vue-router";
import { Eye, EyeOff, PanelLeft, Maximize2, Minimize2 } from "lucide-vue-next";
import { type Layer } from "../data/v2";
import { allowsNetwork, isGlobal } from "../data/v2Charts";
import { binTitle, lower } from "../data/v2Bands";
import V2Formula from "../components/V2Formula.vue";
import {
  headings,
  languages,
  metrics,
  normalized,
  translator,
  type Metric,
  type Language,
} from "./catalog";
import {
  version,
  shapes,
  collect,
  label,
  pretty,
  rank,
  exact,
  formatted,
  getIndex,
  type Index,
  type Series,
  percent,
} from "./series";
import Trend from "./Trend.vue";
import Neighbors from "./Neighbors.vue";
import { coverage, defaults } from "./degree";

const props = defineProps<{ metric: Metric; lang: Language }>();
const m = computed(() => props.metric),
  scope = computed(() => m.value.spec.source),
  pair = computed(() => scope.value === "pair"),
  multi = computed(() => !isGlobal(m.value.spec) && scope.value !== "coverage"),
  globalOK = computed(() => allowsNetwork(m.value.spec));
const route = useRoute(),
  router = useRouter();
const t = (s: string) => translator(props.lang)(s);
const i = computed(() => languages.indexOf(props.lang));
const end = computed(() => m.value.id === "cd" ? 2020 : 2026);
const words: Record<string, string> = {
  inDegree: "入度 · 谁引用我|In-degree · Who cites it|入次数・引用元",
  outDegree: "出度 · 我引用谁|Out-degree · Whom it cites|出次数・引用先",
  addedNodes: "新增作品|New works|新規成果",
  addedEdges: "新增引用|New citations|新規引用",
  nodes: "累计|Cumulative|累積",
  within: "累计|Cumulative|累積",
  forward: "参照 → 目标|Reference → target|基準 → 対象",
  reverse: "目标 → 参照|Target → reference|対象 → 基準",
  in: "入度|In-degree|入次数",
  out: "出度|Out-degree|出次数",
  inWeight: "入权|Incoming|入強度",
  outWeight: "出权|Outgoing|出強度",
  article: "论文|Article|論文",
  review: "综述|Review|総説",
  covered: "至少一科|≥ 1 discipline|1分野以上",
  multi: "至少两科|≥ 2 disciplines|2分野以上",
};
const units: Record<string, string> = {
  w: "部作品|works|件",
  e: "次引用|citations|引用数",
  i: "无量纲|dimensionless|無次元",
  b: "比特|bits|ビット",
  d: "个学科|disciplines|分野",
  p: "%|%|%",
  h: "跳|hops|ホップ",
  a: "指数 α|exponent α|指数 α",
};
const layers = {
  c0: "Concepts · 一级学科 L0|Concepts · Level 0|Concepts · 第1階層 L0",
  c1: "Concepts · 二级学科 L1|Concepts · Level 1|Concepts · 第2階層 L1",
  f: "Topics · 领域 Field|Topics · Field|Topics · 分野 Field",
  s: "Topics · 子领域 Subfield|Topics · Subfield|Topics · 小分野 Subfield",
};
const index = shallowRef<Index>(),
  series = shallowRef<Series[]>([]);
const busy = ref(true),
  failed = ref(false),
  expanded = ref(true),
  drawer = ref(false),
  focus = ref(false),
  picker = ref<HTMLDialogElement>(),
  share = ref<HTMLDialogElement>(),
  link = ref(""),
  copyOK = ref(false);
const l = ref<Layer>("c0"),
  g = ref(0),
  year = ref(2025),
  reference = ref(0),
  ids = ref<number[]>([]),
  all = ref(false),
  hidden = ref<number[]>([]),
  lock = ref<number | null>(null),
  hover = ref<number | null>(null),
  table = ref(false),
  raw = ref(false),
  mode = ref(0),
  bin = ref(0);
const draft = ref<number[]>([]),
  needle = ref(""),
  draftAll = ref(false);
const names = computed(
  () => new Map(index.value?.layers[l.value].map((x) => [x.label, label(x.label, x.name, i.value)])),
);
const name = (n: number) => (n === -1 ? t("全网|All works|全体") : names.value.get(n));
const choices = computed(
  () => index.value?.layers[l.value].filter((r) => !pair.value || r.label !== reference.value) || [],
);
const matches = computed(() =>
  choices.value.filter((r) =>
    normalized([0, 1, 2].map((j) => label(r.label, r.name, j)).join(" ") + r.id).includes(
      normalized(needle.value),
    ),
  ),
);
const fields = computed(() => (scope.value === "types" ? index.value?.types || m.value.keys : m.value.keys));
const key = computed(() => fields.value[mode.value] || fields.value[0]);
const unitCode = computed(() => m.value.units[mode.value] || m.value.units[0]);
const unit = computed(() => t(units[unitCode.value]));
const selected = computed(() =>
  multi.value
    ? [...(all.value && globalOK.value ? [-1] : []), ...ids.value.filter((n) => !pair.value || n !== reference.value)]
    : [-1],
);
const whole = computed(() => isGlobal(m.value.spec) || (globalOK.value && all.value && !ids.value.length));
const active = computed(() => lock.value ?? hover.value);
const visible = computed(() => series.value.filter((s) => !hidden.value.includes(s.n)));
const ranks = computed(() =>
  rank(
    series.value.map((s) => ({ n: s.n, x: s.values[year.value - 1900] })),
    hidden.value,
    raw.value,
  ),
);
// Vue moves keyed legend rows on rank changes. Moving a focused button can blur it.
watch(ranks, () => {
  const target = document.activeElement;
  if (!(target instanceof HTMLButtonElement) || !target.closest(".legend .rank")) return;
  nextTick(() => {
    if (target.isConnected && document.activeElement === document.body)
      target.focus({ preventScroll: true });
  });
});
const byId = computed(() => new Map(series.value.map((s) => [s.n, s])));
const selectedRow = computed(() => byId.value.get(active.value ?? ranks.value[0]?.n));
const tableRows = computed(() =>
  table.value
    ? Array.from({ length: end.value - 1899 }, (_, j) => ({
        year: end.value - j,
        values: formatted(
          visible.value.map((s) => s.values[end.value - j - 1900]),
          raw.value,
        ),
      }))
    : [],
);
const incompatible = computed(() => route.query.v && route.query.v !== version);
const initial = computed(() => defaults(index.value?.layers[l.value] ?? [], l.value, m.value.id));
function preset() {
  return initial.value.subjects.filter((n) => !pair.value || n !== reference.value);
}
function resetSelection() {
  reference.value = initial.value.ref;
  hidden.value = [];
  lock.value = null;
  choose(preset());
}
function direction(next: number) {
  mode.value = next;
  sync();
}
const clean = (s: unknown) => [
  ...new Set(
    String(s ?? "")
      .split(",")
      .filter((v) => /^-?\d+$/.test(v))
      .map(Number),
  ),
];
function restore() {
  if (!index.value || route.params.metric !== m.value.id) return;
  const p = route.query;
  l.value = Object.hasOwn(layers, String(p.layer)) ? (p.layer as Layer) : "c0";
  g.value = [1, 2, 3].includes(Number(p.g)) ? Number(p.g) : 0;
  reference.value = p.ref != null && names.value.has(Number(p.ref)) ? Number(p.ref) : initial.value.ref;
  const selection = p.targets ?? p.subjects ?? p.ids;
  ids.value =
    selection == null
      ? preset()
      : clean(selection).filter((n) => names.value.has(n) && (!pair.value || n !== reference.value));
  all.value = (p.global ?? p.all) === "1";
  const retained = multi.value ? selected.value : ids.value;
  hidden.value = clean(p.hide).filter((n) => retained.includes(n));
  lock.value =
    p.pin != null && retained.includes(Number(p.pin)) && !hidden.value.includes(Number(p.pin))
      ? Number(p.pin)
      : null;
  year.value = Math.max(1900, Math.min(end.value, Math.round(Number(p.at) || 2025)));
  table.value = p.view === "table";
  raw.value = p.raw === "1";
  focus.value = p.focus === "1";
  expanded.value = p.nav !== "0";
  mode.value = fields.value.indexOf(String(p.field));
  if (mode.value < 0) mode.value = p.dir === "in" && m.value.id === "flows" ? 1 : 0;
  bin.value = lower[Number(p.bin)] !== undefined ? Number(p.bin) : 0;
}
function state(same = true) {
  return {
    v: version,
    g: g.value,
    layer: l.value,
    ref: reference.value,
    [pair.value ? "targets" : "subjects"]: ids.value.join(","),
    global: +all.value,
    at: year.value,
    nav: +expanded.value,
    focus: +focus.value,
    pin: lock.value ?? undefined,
    hide: hidden.value.join(","),
    ...(same
      ? {
          field: key.value,
          bin: bin.value,
          view: table.value ? "table" : "line",
          raw: +raw.value,
        }
      : {}),
  };
}
function to(id: string) {
  const query = state(id === m.value.id);
  // Untouched defaults should resolve at the destination (GD uses Physics).
  // Explicit selections and the current chart's share URL remain intact.
  const standard = preset();
  const destination = metrics.find((entry) => entry.id === id);
  if (id !== m.value.id && all.value && ids.value.length === 0 &&
    destination && !allowsNetwork(destination.spec) && !isGlobal(destination.spec)) {
    return {
      path: "/" + props.lang + "/charts/openalex/" + id,
      query: { ...query, global: 0, subjects: undefined, targets: undefined, ref: undefined },
    };
  }
  if (id !== m.value.id && reference.value === initial.value.ref &&
    ids.value.length === standard.length && standard.every((n) => ids.value.includes(n)) &&
    !all.value && lock.value == null && !hidden.value.length) {
    return {
      path: "/" + props.lang + "/charts/openalex/" + id,
      query: { ...query, ref: undefined, targets: undefined, subjects: undefined },
    };
  }
  return { path: "/" + props.lang + "/charts/openalex/" + id, query };
}
let timer: ReturnType<typeof setTimeout>;
function sync() {
  clearTimeout(timer);
  if (route.params.metric === m.value.id && !incompatible.value) router.replace({ query: state() });
}
function setYear(y: number) {
  year.value = Math.min(end.value, Math.max(1900, y));
  clearTimeout(timer);
  timer = setTimeout(sync, 120);
}
function change(n: number | null) {
  lock.value = lock.value === n ? null : n;
  hover.value = null;
  sync();
}
function hide(n: number) {
  hidden.value = hidden.value.includes(n) ? hidden.value.filter((x) => x !== n) : [...hidden.value, n];
  if (lock.value === n) lock.value = null;
  hover.value = null;
  sync();
}
function choose(list: number[], network = false) {
  ids.value = list;
  all.value = network;
  hidden.value = hidden.value.filter((n) => selected.value.includes(n));
  if (lock.value != null && !selected.value.includes(lock.value)) lock.value = null;
  hover.value = null;
  picker.value?.close();
  sync();
}
function compare() {
  draft.value = [...ids.value];
  draftAll.value = all.value;
  needle.value = "";
  picker.value?.showModal();
}
function selectRef(e: Event) {
  const old = reference.value;
  reference.value = Number((e.target as HTMLSelectElement).value);
  choose(ids.value.map((n) => (n === reference.value ? old : n)));
}
const remembered = new Map<Layer, { ids: number[]; ref: number; pin: number | null; hide: number[] }>();
function layer(e: Event) {
  remembered.set(l.value, { ids: ids.value, ref: reference.value, pin: lock.value, hide: hidden.value });
  l.value = (e.target as HTMLSelectElement).value as Layer;
  const last = remembered.get(l.value);
  reference.value = last?.ref ?? initial.value.ref;
  lock.value = last?.pin ?? null;
  hidden.value = last?.hide ?? [];
  choose(last?.ids ?? preset(), all.value);
}
function keydown(e: KeyboardEvent) {
  if (e.key === "Escape") {
    drawer.value = false;
    change(null);
    return;
  }
  if (
    !["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key) ||
    (e.target as HTMLElement).matches("input")
  )
    return;
  e.preventDefault();
  setYear(e.key === "Home" ? 1900 : e.key === "End" ? end.value : year.value + (e.key === "ArrowRight" ? 1 : -1));
  sync();
}
watch([() => route.fullPath, m], restore);
watch(m, () => {
  clearTimeout(timer);
  drawer.value = false;
  remembered.clear();
  hover.value = null;
  picker.value?.close();
  share.value?.close();
});
const retryCount = ref(0);
async function retry() {
  failed.value = false;
  busy.value = true;
  if (index.value) {
    retryCount.value++;
    return;
  }
  try {
    index.value = await getIndex();
    restore();
  } catch {
    failed.value = true;
    busy.value = false;
  }
}
onMounted(retry);
onUnmounted(() => clearTimeout(timer));

// Reserve rows for a shared selection before its shards have arrived.
const placeholderRows = computed(() => {
  if (!multi.value) return 1;
  if (index.value) return Math.min(20, selected.value.length);
  const p = route.query;
  const fromLink = p.targets ?? p.subjects ?? p.ids;
  const n = fromLink == null ? (pair.value ? 9 : 10) : clean(fromLink).length;
  return Math.min(20, n + Number(globalOK.value && (p.global ?? p.all) === "1"));
});
const requestKey = computed(() => {
  if (!index.value || incompatible.value) return "";
  return [
    retryCount.value, m.value.id, g.value, key.value, bin.value,
    multi.value || scope.value === "coverage" ? l.value : "",
    pair.value ? reference.value : "",
    selected.value.join(","),
  ].join(":");
});
const loadedKey = ref("");
const settled = computed(() => !!loadedKey.value && loadedKey.value === requestKey.value);
const fade = ref(false);
watch(
  requestKey,
  async (token, old, cleanup) => {
    if (!token) return;
    failed.value = false;
    fade.value = false;
    hover.value = null;
    if (settled.value) {
      busy.value = false;
      return;
    }
    busy.value = true;
    const controller = new AbortController();
    // Shared reads may finish out of order. Never publish a superseded batch.
    const current = () => !controller.signal.aborted && requestKey.value === token;
    let slow = false;
    const delay = setTimeout(() => {
      slow = true;
    }, 90);
    cleanup(() => {
      clearTimeout(delay);
      controller.abort();
    });
    try {
      const result = await collect(
        index.value!,
        m.value,
        g.value,
        l.value,
        selected.value,
        reference.value,
        key.value,
        bin.value,
        controller.signal,
      );
      if (current()) {
        series.value = result;
        loadedKey.value = token;
        fade.value = slow;
      }
    } catch {
      if (current()) failed.value = true;
    } finally {
      clearTimeout(delay);
      if (current()) busy.value = false;
      controller.abort();
    }
  },
);
function citation() {
  sync();
  link.value = new URL(router.resolve(to(m.value.id)).href, location.origin).href;
  copyOK.value = false;
  share.value?.showModal();
}
async function copy() {
  try {
    await navigator.clipboard.writeText(link.value);
    copyOK.value = true;
  } catch {
    share.value?.querySelector("input")?.select();
  }
}
function csv() {
  const rows = [
    [
      "version",
      "group",
      "layer",
      "metric",
      "field",
      "bin",
      "year",
      "partial",
      "reference",
      "label",
      "name",
      "value",
      "unit",
      "SE",
      "status",
      "hidden",
    ],
  ];
  for (const s of series.value)
    s.source.forEach((v, j) =>
      rows.push([
        version,
        String(g.value),
        l.value,
        m.value.id,
        s.key,
        scope.value === "bands" ? binTitle(bin.value) : "",
        String(j + 1900),
        String(j === 126),
        pair.value ? String(reference.value) : "",
        String(s.n),
        name(s.n)!,
        String(v ?? ""),
        m.value.id === "reach" ? "ratio" : unit.value,
        String(scope.value === "bfs" ? (s.context[m.value.id === "reach" ? "reachSE" : "meanSE"][j] ?? "") : ""),
        String(s.status[j] ?? (v == null ? "missing" : "ok")),
        String(hidden.value.includes(s.n)),
      ]),
    );
  const text = rows.map((r) => r.map((v) => '"' + v.replaceAll('"', '""') + '"').join(",")).join("\r\n");
  const a = document.createElement("a");
  a.download = "OpenAlex-" + m.value.id + "-" + g.value + "-" + l.value + ".csv";
  a.href = URL.createObjectURL(new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8" }));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const detail = computed(() => {
  const s = selectedRow.value;
  if (!s || hidden.value.includes(s.n)) return "";
  const r = s.context,
    j = year.value - 1900;
  let note = "";
  if (scope.value === "bfs")
    note =
      "n " +
      exact(r.sources[j]) +
      " · " +
      t("标准误|SE|標準誤差") +
      " " +
      pretty(m.value.id === "reach" ? percent(r.reachSE[j]) : r.meanSE[j]) +
      " " +
      (m.value.id === "reach" ? t("个百分点|pp|ポイント") : unit.value);
  else if (m.value.id === "gd")
    note =
      "a " +
      exact(r.a[j]) +
      " · b " +
      exact(r.b[j]) +
      " · c " +
      exact(r.c[j]) +
      " · N " +
      exact(r.N[j]) +
      " " +
      t(
        ["", "空集|Empty|空集合", "零交|No overlap|共通項なし", "零分母|Zero denominator|分母ゼロ"][
          Number(s.status[j])
        ] || "",
      );
  else if (scope.value === "entropy") note = "n₊ " + exact(r.nPositive[j]) + " · Σd " + exact(r.volume[j]);
  else if (scope.value === "fit")
    note =
      "m " +
      exact(r.xmin[j]) +
      " · n " +
      exact(r.nTail[j]) +
      " · KS " +
      pretty(r.ks[j]) +
      " · p " +
      pretty(r.p[j]) +
      " · LLR " +
      pretty(r.llr[j]);
  else if (scope.value === "cd5") note = t("有效作品|Valid works|有効成果") + " " + exact(r.valid[j]);
  else if (j === 0 && s.key.startsWith("added"))
    note = "1899 · " + exact((r as unknown as Record<string, number>)["pre1900" + s.key.slice(5)]);
  return note ? name(s.n) + " · " + note : "";
});
const formula = computed(() => {
  const original = m.value.spec.formula;
  if (key.value === "inDegree" || key.value === "inWeight")
    return original.replace("^+", "^-").replace("w_{AB}", "w_{BA}");
  if (m.value.id === "flows" && key.value === "reverse")
    return String.raw`w_{BA}=\sum_{i\to j}[B\in L_i][A\in L_j]`;
  if (m.value.id === "population" && mode.value) return String.raw`\Delta N_{A,t}=N_{A,t}-N_{A,t-1}`;
  if (m.value.id === "internal" && mode.value) return String.raw`\Delta w_{AA,t}=w_{AA,t}-w_{AA,t-1}`;
  return original;
});
const method = computed(() =>
  t(
    (
      {
        works:
          "|Count work i once when its publication year yᵢ is known and no later than t. Early coverage can change with retrospective indexing.|yᵢ は成果 i の出版年。t 年までに公表された成果を1回計上。年不明は除外。遡及収録に注意。",
        links:
          "|i cites j. Both publication years must be known and neither may exceed t. The reverse is a separate citation.|i は j を引用。出版年がともに既知で t 年以下の場合に計上。逆方向は別の引用。",
        added:
          "|X is cumulative works or citations. t is the year on the axis. If the previous baseline is missing the change is unknown.|X は成果数または引用数の累積値、t は横軸の年。前年の基準値がなければ欠測。",
        types:
          "|V is the selected set through year t. T is the recorded work type. Classification follows the fixed snapshot.|V は t 年までの対象、T は成果の種類。過去年にも同一スナップショットの分類を適用。",
        coverage:
          "|Lᵢ is the set of distinct labels for work i in this layer. r is 1 or 2. Counts overlap and cannot be added.|Lᵢ はこの階層で成果 i に付くラベル集合。r は1または2。重複するため合算不可。",
        classified:
          "|i cites j and L is the label set in the selected layer. Unlabelled endpoints remain in the network.|i は j を引用。L は指定階層のラベル集合。ラベルなしの端点はこの図だけで除外。",
        population:
          "|A is the selected discipline. Lᵢ is the set of labels on work i. Annual additions subtract the previous year, including the 1899 baseline.|A は対象分野、Lᵢ は成果 i のラベル集合。新規数は前年累積との差。初年基準は1899年。",
        internal:
          "|Both endpoints have A in their label sets. This diagonal is excluded from cross-discipline weights. Annual changes subtract prior totals.|両端のラベル集合に A がある引用。分野間の重みには含めない。年間増分は前年との差。",
        degree:
          "|w measures citations from the first discipline to the second. Count B once when the weight is positive. Exclude the diagonal.|w は第1分野から第2分野への引用数。正の重みの B を1回数え、対角は除外。",
        weight:
          "|Sum citations w over other disciplines B. Full counting means this sum can exceed work-level citations.|他分野 B への、または B からの引用数 w の和。全数集計のため成果間の引用数を超え得る。",
        flows:
          "|A is the reference and B the target. i cites j. L denotes the endpoint label set. One citation may occur in multiple pairs.|A は基準、B は対象。i は j を引用。L は各端点のラベル集合。1件の引用が複数の組に入る場合がある。",
        overlap:
          "|V denotes the works assigned to each discipline. This symmetric intersection counts works.|V は各分野の成果集合。両方に属する成果数であり、引用数と異なる。",
        entropy:
          "|dᵢ is undirected degree and pᵢ = dᵢ / Σd. The entropy of an edgeless graph is undefined.|dᵢ は無向次数、pᵢ = dᵢ / Σd。辺がないと未定義。",
        bands:
          "|b gives inclusive lower bounds. The next bound is exclusive. The last bin is open-ended. Degrees are measured inside the selected graph.|b は下限を含み、次の上限は含まない。最終階級に上限なし。選択したグラフ内の次数。",
        gd: "|a and b count distinct works citing each discipline, c counts shared sources, N is the annual network size. Empty sets, zero overlap or a zero denominator give no result. Values can exceed 1.|a、b は各分野を引用する成果数、c は共通の引用元、N は年末の全成果数。空集合、共通項なし、分母ゼロは欠測。1を超える場合もあります。",
        cd: "|i cites only the focal work, j cites both, k cites only its references. Count each follow-up once. Exclude empty reference sets and zero denominators.|i は対象のみ、j は両方、k は参考文献のみを引用する成果数。重複、参考文献なし、分母ゼロを除く。",
        power:
          "|m minimizes KS on the candidate grid. α is the discrete tail exponent. 99 bootstraps hold m fixed. Insufficient tails give gaps. A fit is not proof.|m は候補のうち KS が最小の開始点、α は離散裾指数。m 固定で99回再標本化。標本不足は欠測。適合は証明にならない。",
        normalized:
          "|H is entropy in bits. Divide by log₂ of the number of works with positive degree. Values close to one indicate more uniform degree shares.|H はビット単位のエントロピー。正の次数を持つ成果数の底2の対数で割る。1に近いほど分布が均等。",
      } as Record<string, string>
    )[m.value.id] ||
      (scope.value === "bfs"
        ? "|Nₕ is stratum size. r̄ₕ and t̄ₕ average reachable counts and distance sums over sources. Out-degree groups are 0, 1–9, 10–49, ≥50. Missing SE is not zero.|Nₕ は層の母数、r̄ₕ は到達数の平均、t̄ₕ は距離合計の平均。出次数0、1–9、10–49、50以上で層化。標準誤差の欠測はゼロと異なる。"
        : "|Annual graph of selected works. Count each label once per work. Do not add overlapping disciplines. Missing values are omitted.|対象成果の年次グラフ。各成果の同じラベルは1回だけ集計。重複分野は合算不可。欠測値は空白。"),
  ),
);

// Keep the *entire* last successful sheet together, including names, year,
// scale and explanatory values. A pending selection belongs to the controls only.
function snapshot() {
  const titles = names.value;
  const globalName = name(-1);
  const qualifiers = [
    m.value.titles[i.value],
    "ABCD"[g.value] + " / " + l.value,
    pair.value ? name(reference.value) : "",
    fields.value.length > 1 ? t(words[key.value] || key.value) : "",
    scope.value === "bands" ? binTitle(bin.value) : "",
    unit.value,
  ];
  return {
    layer: l.value, g: g.value, titles, incoming: key.value === "inDegree",
    max: m.value.id === "degree" ? titles.size - 1 : undefined,
    title: m.value.titles[i.value], id: m.value.id, end: end.value,
    unit: unit.value, unitCode: unitCode.value, year: year.value,
    active: active.value, lock: lock.value, hidden: hidden.value,
    visible: visible.value, ranks: ranks.value, byId: byId.value,
    raw: raw.value, table: table.value, tableRows: tableRows.value,
    detail: detail.value, count: series.value.length,
    group: "ABCD"[g.value], description: qualifiers.filter(Boolean).join(" · "),
    name: (n: number) => n === -1 ? globalName : titles.get(n),
  };
}
type Frame = ReturnType<typeof snapshot>;
const frame = computed<Frame | undefined>((previous) => settled.value ? snapshot() : previous);
</script>
<template>
  <main class="reader" :class="{ collapsed: !expanded || focus, focus }">
    <button v-if="drawer" class="scrim" aria-label="Close" @click="drawer = false"></button>
    <aside :class="{ drawer }" @keydown.esc="drawer = false">
      <div class="folio">OPENALEX · 20 <button class="touch" @click="drawer = false">×</button></div>
      <section v-for="(heading, j) in headings.slice(0, 6)" :key="j">
        <h3>{{ t(heading) }}</h3>
        <RouterLink
          v-for="item in metrics.filter((x) => x.category === j)"
          :key="item.id"
          :to="to(item.id)"
          :class="{ here: item.id === m.id }"
        ><small>{{ item.order }}</small> {{ item.titles[i] }}</RouterLink>
      </section>
    </aside>
    <article>
      <div class="bar">
        <button
          class="desk"
          :aria-expanded="expanded"
          @click="
            expanded = !expanded;
            sync();
          "
        >
          <PanelLeft :size="16" /> {{ t("指标导航|Indicators|指標一覧") }}
        </button>
        <button class="touch" @click="drawer = true">
          <PanelLeft :size="16" /> {{ t("选择指标|Choose metric|指標を選択") }}
        </button>
        <span class="folio">OPENALEX / FIG. {{ m.order }}</span>
        <button
          class="right"
          @click="
            focus = !focus;
            sync();
          "
        >
          <component :is="focus ? Minimize2 : Maximize2" :size="15" />{{
            t(focus ? "退出|Exit|終了" : "专注|Focus|集中")
          }}
        </button>
      </div>
      <h1>{{ m.titles[i] }}</h1>
      <p class="intro">
        {{
          m.id === "normalized"
            ? t(
              "各学科内部，引用连接在作品之间分布得有多均匀？|How evenly are citation links distributed among works in each discipline?|各分野の研究成果間で、引用のつながりはどれほど均等に分布しているか。",
            )
            : m.notes[i]
        }}
      </p>
      <div v-if="incompatible">
        {{ t("此版本不可用|Version not available|この版は利用できません") }} ·
        <RouterLink :to="{ path: route.path }">{{ version }}</RouterLink>
      </div>
      <template v-else>
        <div class="controls" :inert="!index || undefined">
          <label><input
            type="checkbox"
            :checked="g < 2"
            @change="
              g = g ^ 2;
              sync();
            "
          />{{ t("含扩展作品|Include extended works|拡張成果を含む") }} (XPAC)</label>
          <label><input
            type="checkbox"
            :checked="!!(g % 2)"
            @change="
              g = g ^ 1;
              sync();
            "
          />{{ t("排除图书类及缺失类型|Exclude books & missing types|図書類・種類不明を除外") }}</label>
          <label v-if="!whole">{{ t("学科定义|Classification|分野定義")
          }}<select :value="l" :disabled="!index" @change="layer">
            <option v-for="(word, k) in layers" :key="k" :value="k">{{ t(word) }}</option>
          </select></label>
        </div>
        <p v-if="whole" class="scope-note">
          {{ t("范围为筛选后的作品全网，包含未分类作品，不按学科划分。|Scope: all filtered works, including unclassified works, regardless of discipline.|対象は条件に合う全成果です。未分類の成果も含み、分野別には集計しません。") }}
        </p>
        <div v-if="scope === 'bfs'" class="warn">
          {{
            t(
              "探索性估计。独立重抽最大差异为 1.188 个百分点、6.18 跳，不宜把相邻年的小幅变化解读为趋势。|Exploratory estimate. Independent redraws differed by up to 1.188 percentage points or 6.18 hops. Avoid interpreting small annual shifts.|探索的推定。再抽出時の最大差は1.188ポイントと6.18ホップ。小さな年次差を傾向と解釈しないでください。",
            )
          }}
        </div>
        <div class="bar actions" :inert="!index || undefined">
          <button
            :class="{ primary: !table }"
            @click="
              table = false;
              sync();
            "
          >
            {{ t("折线|Lines|折れ線") }}</button><button
              :class="{ primary: table }"
              @click="
                table = true;
                sync();
              "
            >
              {{ t("表格|Table|表") }}
            </button>
          <select v-if="fields.length > 1" v-model="mode" :aria-label="t('指标方向或类型|Direction or type|方向または種類')" @change="sync">
            <option v-for="(k, j) in fields" :key="k" :value="j">{{ t(words[k] || k) }}</option>
          </select>
          <select v-if="scope === 'bands'" v-model="bin" aria-label="Degree" @change="sync">
            <option v-for="(_, j) in lower" :key="j" :value="j">{{ binTitle(j) }}</option>
          </select>
          <button @click="citation">↗ {{ t("分享|Share|共有") }}</button><button :disabled="!settled || !series.length" @click="csv">↓ CSV</button>
          <div v-if="multi" class="bar quick">
            <button class="accent" @click="compare">
              ＋ {{ whole ? t("比较学科|Compare disciplines|分野を比較") : t("选择学科|Disciplines|分野を選択") }}
              <template v-if="!whole"> · {{ index ? selected.length : "…" }}</template>
            </button>
            <button v-if="!whole" @click="resetSelection">{{ t("恢复默认|Reset|初期設定") }}</button>
            <button v-if="!whole" @click="choose(choices.map((x) => x.label))">{{ t("全选|All|全選択") }}</button>
            <button v-if="!whole" @click="choose([])">{{ t("清空|Clear|クリア") }}</button>
          </div>
        </div>
        <label v-if="pair">{{ t("固定参照|Reference|基準分野") }}
          <select :value="reference" :disabled="!index" @change="selectRef">
            <option v-for="[n, title] of names" :key="n" :value="n">{{ title }}</option>
          </select></label>
        <div class="sheet-wrap" :aria-busy="busy">
          <div v-if="failed" class="update error"><span role="alert">
            {{ t(frame ? "更新失败，仍显示上次结果|Update failed · previous results|更新失敗・前回の結果" : "数据加载失败|Load failed|読み込み失敗") }}
            <button @click="retry">{{ t("重试|Retry|再試行") }}</button></span>
          </div>
          <div v-else-if="busy" class="update"><span role="status">
            {{ t(frame ? "更新中 · 上次结果|Updating · previous results|更新中・前回の結果" : "读取年度序列…|Loading annual series…|年次データを読込中…") }}</span>
          </div>
          <div v-if="!frame" class="sheet skeleton" :data-metric="m.id" aria-hidden="true">
            <div class="canvas">
              <div v-if="m.id === 'degree'" class="breadth-placeholder"></div>
              <div class="grid-placeholder"></div>
            </div>
            <div class="legend"><div v-for="j in placeholderRows" :key="j"></div></div>
          </div>
          <div v-else class="sheet" :class="{ stale: !settled, refreshed: fade }" :inert="!settled || undefined" :data-metric="frame.id" :data-group="frame.group" @keydown="keydown">
            <div class="canvas">
              <div v-if="!settled" class="bar guide prior">{{ frame.description }}</div>
              <div v-else class="bar guide">
                <b>{{ frame.unit }} · {{ t(frame.id === "cd" ? "发表年|Publication year|出版年" : "年份|Year|年") }}</b><span class="right">{{
                  t(
                    frame.id === "cd"
                      ? "五年完整窗口|Five full years|5暦年"
                      : "* 2026 未完整|* 2026 partial|* 2026年は途中",
                  )
                }}</span>
              </div>
              <Neighbors
                v-if="frame.max && frame.visible.length"
                :lang="lang"
                :lock="frame.lock"
                :names="frame.titles"
                :rows="frame.visible"
                :year="frame.year"
                :group="frame.g"
                :layer="frame.layer"
                :incoming="frame.incoming"
                @direction="direction"
                @year="setYear"
              />
              <p v-if="!frame.visible.length" class="empty">
                {{ t("暂无可见系列|No visible series|表示中の系列なし") }}
                <button @click="frame.count ? hide(hidden[0]) : compare()">
                  {{ t("显示系列|Show series|表示") }}
                </button>
              </p>
              <div v-else-if="frame.table" class="table">
                <table>
                  <thead>
                    <tr>
                      <th>{{ t("年份|Year|年") }}</th>
                      <th v-for="s in frame.visible" :key="s.n">{{ frame.name(s.n) }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="r in frame.tableRows" :key="r.year" :class="{ hot: r.year === frame.year }">
                      <td>
                        <button @click="setYear(r.year)">{{ r.year }}{{ r.year === 2026 ? "*" : "" }}</button>
                      </td>
                      <td v-for="(v, j) in r.values" :key="j">{{ v }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <Trend
                v-else
                :series="frame.visible"
                :year="frame.year"
                :end="frame.end"
                :label="frame.title"
                :integral="['w', 'd', 'e'].includes(frame.unitCode)"
                :degree-max="frame.max"
                :active="frame.active"
                @year="setYear"
                @pin="change"
                @hover="hover = $event"
              />
              <div class="read">
                <strong>{{ frame.year }}{{ frame.year === 2026 ? "*" : "" }}</strong>
                <button v-if="frame.lock != null" @click="change(null)">
                  ◆ {{ frame.name(frame.lock) }} · {{ t("取消锁定|Unpin|固定を解除") }}</button><span v-else>{{
                  t(
                    "移动读数 · 点击图例锁定 · 缺测断线|Move to read · Pin in legend · Gaps for missing values|移動で年を確認 · 凡例で固定 · 欠測は空白",
                  )
                }}</span>
              </div>
              <input
                type="range"
                :aria-label="t('读数年份|Year|年')"
                min="1900"
                :max="frame.end"
                :value="frame.year"
                @input="setYear(Number(($event.target as HTMLInputElement).value))"
              />
              <div class="detail">{{ frame.detail }}</div>
            </div>
            <section class="legend" :aria-label="t('排序图例|Ranked legend|順位付き凡例')">
              <div class="bar">
                <button aria-label="−1" @click="setYear(year - 1)">‹</button><strong aria-live="polite">{{ frame.year }}{{ frame.year === 2026 ? "*" : "" }}</strong><button aria-label="+1" @click="setYear(year + 1)">›</button><button
                  class="right"
                  @click="
                    raw = !raw;
                    sync();
                  "
                >
                  {{ t(frame.raw ? "精简值|Compact|簡略値" : "查看原值|Full values|元の値") }}
                </button>
              </div>
              <div class="bar caption">
                {{ t("排名 系列|Rank Series|順位 系列")
                }}<span class="right">{{ frame.max ? t("邻居数 · 覆盖率|Count · Coverage|分野数・接続率") : t("当年值 ↓|Value ↓|値 ↓") }}</span>
              </div>
              <div
                v-for="r in frame.ranks"
                :key="r.n"
                class="rank"
                :class="{ hot: frame.active === r.n, off: frame.hidden.includes(r.n) }"
                :data-n="r.n"
                @mouseenter="hover = hidden.includes(r.n) ? null : r.n"
                @mouseleave="hover = null"
              >
                <button
                  class="pick"
                  :disabled="frame.hidden.includes(r.n)"
                  :aria-pressed="frame.lock === r.n"
                  @focus="hover = r.n"
                  @blur="hover = null"
                  @click="change(r.n)"
                >
                  <em>{{ r.place ?? "—" }}</em>
                  <svg
                    viewBox="0 0 36 18"
                    width="36"
                    aria-hidden="true"
                    :style="{ color: frame.byId.get(r.n)!.styles.color }"
                  >
                    <path
                      d="M0 9H36"
                      :stroke-dasharray="frame.byId.get(r.n)!.styles.dash"
                      stroke="currentColor"
                      stroke-width="2"
                    />
                    <path
                      :d="shapes[frame.byId.get(r.n)!.styles.shape]"
                      transform="translate(18 9)"
                      fill="currentColor"
                    />
                  </svg>
                  <span>{{ frame.name(r.n) }}{{ frame.lock === r.n ? " ◆" : "" }}</span><b v-if="frame.max && !frame.hidden.includes(r.n) && r.x != null" class="degree-value">
                    {{ r.text }}/{{ frame.max }} <span>{{ coverage(r.x, frame.max) }}</span>
                  </b><b v-else>{{ frame.hidden.includes(r.n) ? "—" : r.text }}</b>
                </button>
                <button
                  class="eye"
                  :aria-label="
                    t(frame.hidden.includes(r.n) ? '显示|Show|表示' : '隐藏|Hide|非表示') + ' ' + frame.name(r.n)
                  "
                  @click="hide(r.n)"
                >
                  <component :is="hidden.includes(r.n) ? EyeOff : Eye" :size="15" />
                </button>
              </div>
              <p class="caption">
                {{ frame.visible.length }} / {{ frame.count }} ·
                {{ t("按原值降序，— 缺测|Sorted by raw value · — missing|元の値の降順 · — 欠測") }}
              </p>
            </section>
          </div>
        </div>
        <p v-if="m.id === 'degree'" class="scope-note">
          {{ t("邻居数衡量连接广度，不代表引用强度。上限是同层学科总数减 1。点图例锁定学科，再查看邻居与次数。|Neighbor counts measure breadth, not citation volume. The maximum excludes the discipline itself. Pin a legend entry to inspect its neighbors.|分野数はつながりの広さを示し、引用の多さは示しません。上限は同階層の総分野数から1を引いた値です。凡例で分野を固定すると、相手分野別の引用数を確認できます。") }}
        </p>
        <div class="bar source">
          <RouterLink :to="'/' + lang + '/datasets/openalex/releases/' + version">OpenAlex · 2026.10.14 ↗</RouterLink>{{
            t(
              "固定快照按发表年回溯 · 不等于当年收录情况|Retrospective by publication year, not historic coverage|出版年で遡及、当時の収録状況とは異なる",
            )
          }}
        </div>
        <div class="method">
          <section>
            <h3>{{ t("计算与解读|How to read this|計算と解釈") }}</h3>
            <details v-if="m.id === 'degree'">
              <summary>{{ t("如何计算邻居数与覆盖率|Counting neighbors and coverage|分野数と接続率の計算") }}</summary>
              <V2Formula :expression="formula" />
              <p>{{ t("A 是所看学科，B 是同层其他学科。w 的第一个下标是施引方，第二个是被引方。方括号内为真计 1，否则计 0。排除 A 自身，多标签引用按两端标签组合全计。|A is the focal discipline and B another discipline at the same level. In w, the first index cites the second. Brackets count 1 if true and 0 otherwise. Exclude A itself and count each label pair in full.|A は対象分野、B は同じ階層の他分野です。w の第1添字が引用元、第2添字が引用先です。角括弧の条件を満たせば1、満たさなければ0。自分野を除き、複数ラベルの組み合わせをすべて数えます。") }}</p>
              <V2Formula expression="C_A = 100 \cdot d_A / (K-1) \%" />
              <p>{{ t("K 是同层学科总数，与图例选了几科无关。例：在 19 科中，一科引用 A 一次，另一科引用 A 一百次，若没有其他来源，A 的入度为 2，覆盖率是 2/18 ≈ 11.1%。出度反转方向。|K counts all disciplines at this level, including unselected ones. Example: of 19 disciplines, one cites A once and another 100 times. With no other sources, A has in-degree 2 and coverage 2/18 ≈ 11.1%. Reverse the direction for out-degree.|K は未選択の分野を含む同階層の総分野数です。例として全19分野のうち、ある分野が A を1回、別の分野が100回引用し、他に引用元がなければ、入次数は2、接続率は2/18 ≈ 11.1%です。出次数では向きを逆にします。") }}</p>
            </details>
            <template v-else>
              <V2Formula :expression="formula" />
              <p>{{ lang === "zh" ? m.spec.symbols + " " + m.spec.limit : method }}</p>
            </template>
            <p v-if="scope === 'bfs'">
              {{
                t(
                  "低出度层样本构成可显著改变结果。2024 年 C 组出度 1–9 层，16 个起点中可达不足百万目标的从 1 个变为 6 个。|Results depend on the low-degree sample. In group C in 2024, the number of sources reaching fewer than a million targets changed from 1 to 6 of 16 in the 1–9 band.|低次数層の標本構成に注意。2024年のC群で出次数1～9の16起点のうち到達先が100万未満の起点は再抽出で1から6に変化。",
                )
              }}
            </p>
            <details>
              <summary>{{ t("筛选口径与局限|Filters & limitations|条件と限界") }}</summary>
              {{
                t(
                  "XPAC 关闭时仅保留核心作品。清理类型时去空白、缺失及忽略大小写含 book 的类型。L1 直接得分 ≥ 0.3，L0 取直接达标与达标 L1 全部父级并集。Topics 所有标签映射并在各层去重。学科全计数，切换分类不改变全网。|XPAC off keeps core works only. Remove blanks, missing types and any case-insensitive book match. L1 uses scores ≥ 0.3. L0 unites direct matches and all qualifying L1 parents. Map all Topics and deduplicate per level. Full counting by discipline never changes the global graph.|XPAC を外すと中核成果のみ。種類不明、空白、大小文字を問わず book を含む種類を除外。L1 は直接スコア0.3以上、L0 は直接該当と該当 L1 の全親分野の和集合。全 Topics を階層別に重複排除し各分野に全数計上。全体の値は不変。",
                )
              }}
            </details>
          </section>
          <section>
            <h3>{{ t("相关指标|Related indicators|関連指標") }}</h3>
            <RouterLink v-for="k in m.related" :key="k" :to="to(k)">{{ metrics.find((x) => x.id === k)!.titles[i] }} →</RouterLink>
          </section>
        </div>
      </template>
    </article>
    <dialog v-if="multi" ref="picker">
      <div class="bar">
        <h2>{{ t("比较学科|Compare disciplines|分野を比較") }}</h2>
        <button class="right" aria-label="Close" @click="picker?.close()">×</button>
      </div>
      <input
        v-model="needle"
        type="search"
        autofocus
        :placeholder="t('搜索学科|Search disciplines|分野を検索')"
      />
      <div class="bar">
        <label v-if="globalOK"><input v-model="draftAll" type="checkbox" />{{ name(-1) }}</label><button @click="draft = choices.map((x) => x.label)">{{ t("全选|All|全選択") }}</button><button
          @click="
            draft = [];
            draftAll = false;
          "
        >
          {{ t("清空|Clear|クリア") }}</button>{{ matches.length }} / {{ choices.length }}
      </div>
      <div class="checks">
        <label v-for="r in matches" :key="r.label"><input v-model="draft" type="checkbox" :value="r.label" />{{ name(r.label) }}</label>
      </div>
      <button class="accent" @click="choose(draft, draftAll)">
        {{ t("应用比较|Apply|適用") }} · {{ draft.length + Number(draftAll) }}
      </button>
    </dialog>
    <dialog ref="share">
      <div class="bar">
        <h2>{{ t("分享当前视图|Share this view|この表示を共有") }}</h2>
        <button class="right" aria-label="Close" @click="share?.close()">×</button>
      </div>
      <input readonly :value="link" @focus="($event.target as HTMLInputElement).select()" /><button
        class="accent"
        @click="copy"
      >
        {{ t(copyOK ? "已复制|Copied|コピー済み" : "复制链接|Copy URL|リンクをコピー") }}
      </button>
    </dialog>
  </main>
</template>
