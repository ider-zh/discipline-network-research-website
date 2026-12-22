<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { num } from "../data/v2Charts";
import type { Values } from "../data/v2";
const props = defineProps<{
  series: { name: string; values: Values; color: string; unit: string; sources?: Values }[];
  title: string;
  unit: string;
  axis: number[];
}>();
const svg = ref<SVGSVGElement>();
const width = ref(600);
const hover = ref<number>();
let observer: ResizeObserver | undefined;
onMounted(() => {
  observer = new ResizeObserver((entries) => {
    width.value = Math.max(200, entries[0].contentRect.width);
  });
  observer.observe(svg.value!);
});
onUnmounted(() => observer?.disconnect());
const ticks = computed(() => {
  const all = props.series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const min = all.reduce((a, b) => Math.min(a, b), 0),
    max = all.reduce((a, b) => Math.max(a, b), 0);
  const count = width.value < 480 ? 2 : 4;
  const domain = max - min || 1;
  const integer = all.every(Number.isSafeInteger);
  return Array.from({ length: count + 1 }, (_, i) =>
    integer ? Math.round(min + (domain * i) / count) : min + (domain * i) / count,
  ).filter((x, i, a) => !i || x !== a[i - 1]);
});
const tickLabel = (t: number) => (Number.isInteger(t) ? num(t) : String(+t.toPrecision(3)));
const left = computed(() => Math.max(48, ...ticks.value.map((t) => tickLabel(t).length * 9 + 12)));
const x = (i: number) => left.value + ((width.value - left.value - 24) * i) / (props.axis.length - 1);
const y = (value: number) => 222 - (192 * (value - ticks.value[0])) / (ticks.value.at(-1)! - ticks.value[0]);
const marks = computed(() =>
  width.value - left.value < 155 ? [0, props.axis.length - 1] : width.value < 480 ? [0, 60, props.axis.length - 1] : [0, 25, 50, 75, 100, props.axis.length - 1],
);
const paths = computed(() =>
  props.series.map((s) => {
    let path = "";
    const dots: { x: number; y: number }[] = [];
    s.values.forEach((v, i) => {
      if (v === null) return;
      const start = s.values[i - 1] == null;
      path += (start ? "M" : "L") + x(i) + "," + y(v);
      if (start && s.values[i + 1] == null) dots.push({ x: x(i), y: y(v) });
    });
    return { color: s.color, path, dots };
  }),
);
function keyYear(e: KeyboardEvent) {
  const last = props.axis.length - 1,
    h = hover.value ?? last;
  const index = { ArrowLeft: h - 1, ArrowRight: h + 1, Home: 0, End: last }[e.key];
  if (index === undefined) return;
  e.preventDefault();
  hover.value = Math.min(last, Math.max(0, index));
}
function pointer(event: PointerEvent) {
  const offset = event.clientX - svg.value!.getBoundingClientRect().left;
  hover.value = Math.min(
    props.axis.length - 1,
    Math.max(
      0,
      Math.round(((offset - left.value) / (width.value - left.value - 24)) * (props.axis.length - 1)),
    ),
  );
}
</script>
<template>
  <div>
    <svg
      ref="svg"
      role="img"
      tabindex="0"
      :aria-label="
        title + '，横轴年份，纵轴' + unit + '。方向键逐年查看，Home 和 End 跳至首尾。完整数值见图下年度表。'
      "
      @keydown="keyYear"
      @blur="hover = undefined"
      @pointermove="pointer"
      @pointerleave="hover = undefined"
    >
      <g v-for="t in ticks" :key="t">
        <line :x1="left" :x2="width - 24" :y1="y(t)" :y2="y(t)" stroke="#e1e6e4" />
        <text :x="left - 7" :y="y(t) + 4" text-anchor="end">
          {{ tickLabel(t) }}
        </text>
      </g>
      <text v-for="i in marks" :key="i" :x="x(i)" y="244" text-anchor="middle">
        {{ axis[i] }}{{ axis[i] === 2026 ? "*" : "" }}
      </text>
      <g v-for="(s, j) in paths" :key="j">
        <path
          :d="s.path"
          fill="none"
          :stroke="s.color"
          stroke-width="2.3"
          stroke-linejoin="round"
          :stroke-dasharray="j % 2 ? '7 3' : undefined"
        />
        <circle v-for="dot in s.dots" :key="dot.x" :cx="dot.x" :cy="dot.y" r="2.5" :fill="s.color" />
      </g>
      <line
        v-if="hover !== undefined"
        :x1="x(hover)"
        :x2="x(hover)"
        y1="20"
        y2="222"
        stroke="#687083"
        stroke-dasharray="3 3"
      />
    </svg>
    <div class="readout" aria-live="polite" aria-atomic="true">
      <strong>{{ axis[hover ?? axis.length - 1] }} 年</strong>
      <span v-if="series[0]?.sources">抽样 {{ num(series[0].sources[hover ?? axis.length - 1]) }} 源</span>
      <span
        v-for="s in series"
        :key="s.name"
        :style="{ borderLeft: '3px solid ' + s.color, paddingLeft: '6px', maxWidth: '100%' }"
      >
        {{ s.name }}
        {{ num(s.values[hover ?? axis.length - 1])
        }}{{ s.unit !== unit && s.values[hover ?? axis.length - 1] !== null ? " " + s.unit : "" }}
      </span>
    </div>
  </div>
</template>
<style scoped>
svg {
  width: 100%;
  height: 260px;
  margin-block: 9px;
  display: block;
  overflow: visible;
}
text {
  fill: #596671;
  font-size: 14px;
}
.readout {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 22px;
  font-size: 14px;
  line-height: 1.6;
  font-variant-numeric: tabular-nums;
}
</style>
