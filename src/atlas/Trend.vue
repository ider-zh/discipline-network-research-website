<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from "vue";
import { degreeTicks } from "./degree";
import { shapes, pretty, type Series } from "./series";
const props = defineProps<{
  series: Series[];
  year: number;
  end: number;
  active: number | null;
  integral: boolean;
  degreeMax?: number;
  label: string;
}>();
const emit = defineEmits<{ year: [number]; hover: [number | null]; pin: [number] }>();
const host = ref<HTMLElement>(),
  width = ref(680);
let ro: ResizeObserver;
onMounted(() => {
  width.value = host.value!.clientWidth;
  ro = new ResizeObserver(([entry]) => {
    width.value = entry.contentRect.width;
  });
  ro.observe(host.value!);
});
onUnmounted(() => ro.disconnect());
const height = computed(() => (width.value < 450 ? 245 : width.value < 660 ? 340 : 412));
const scale = computed(() => {
  if (props.degreeMax) return { low: 0, high: props.degreeMax, ticks: degreeTicks(props.degreeMax) };
  let low = Infinity,
    high = -Infinity;
  for (const s of props.series)
    for (const v of s.values)
      if (v != null) {
        low = Math.min(v, low);
        high = Math.max(v, high);
      }
  if (!Number.isFinite(low)) {
    low = 0;
    high = 1;
  }
  const delta = (high - low || Math.abs(high) * 0.1 || 1) / (width.value < 450 ? 4 : 6),
    pow = 10 ** Math.floor(Math.log10(delta));
  let step = [1, 2, 2.5, 5, 10].find((f) => f * pow >= delta)! * pow;
  if (props.integral) step = Math.max(1, Math.ceil(step));
  low = Math.floor(low / step) * step;
  high = Math.ceil(high / step) * step;
  if (high === low) high += step;
  const ticks = Array.from({ length: 1 + Math.round((high - low) / step) }, (_, i) =>
    Number((low + i * step).toPrecision(12)),
  );
  return { low, high, ticks };
});
const axis = computed(() => {
  const { ticks, low, high } = scale.value;
  const step = ticks[1] - ticks[0];
  const labels = ticks.map((v) =>
    pretty(v, Math.max(4, Math.ceil(Math.log10(Math.abs(v / step) || 1)) + 2)),
  );
  const left = Math.max(...labels.map((x) => x.length)) * 9 + 12,
    right = width.value - 26;
  const years =
    right - left < 160
      ? [1900, props.end]
      : right - left < 230
        ? [1900, 1960, props.end]
        : right - left < 390
          ? [1900, 1940, 1980, props.end]
          : [1900, 1920, 1940, 1960, 1980, 2000, props.end];
  return { ticks, labels, left, right, low, high, years };
});
const x = (t: number) =>
  axis.value.left + ((t - 1900) * (axis.value.right - axis.value.left)) / (props.end - 1900);
const y = (v: number) =>
  height.value - 32 - ((v - axis.value.low) * (height.value - 48)) / (axis.value.high - axis.value.low);
const lines = computed(() =>
  props.series.map((s) => {
    let path = "";
    s.values.forEach((v, i) => {
      if (v != null)
        path +=
          (s.values[i - 1] == null ? "M" : "L") +
          x(i + 1900).toFixed(2) +
          "," +
          y(v).toFixed(2) +
          (s.values[i - 1] == null && s.values[i + 1] == null ? "h.1" : "");
    });
    return { s, path };
  }),
);
let start: number | null = null;
function point(e: PointerEvent) {
  const r = host.value!.getBoundingClientRect(),
    d = e.clientX - r.left - axis.value.left;
  const year = Math.min(
    props.end,
    Math.max(1900, 1900 + Math.round((d * (props.end - 1900)) / (axis.value.right - axis.value.left))),
  );
  emit("year", year);
  let hit = null,
    best = 13;
  for (const s of props.series) {
    const v = s.values[year - 1900];
    if (v == null) continue;
    const dist = Math.abs(y(v) - e.clientY + r.top);
    if (dist < best) {
      hit = s.n;
      best = dist;
    }
  }
  emit("hover", hit);
  return hit;
}
function down(e: PointerEvent) {
  start = e.clientX;
  (e.currentTarget as Element).setPointerCapture(e.pointerId);
  point(e);
}
function up(e: PointerEvent) {
  const hit = point(e);
  if (start != null && Math.abs(e.clientX - start) < 5 && hit != null) emit("pin", hit);
  start = null;
}
</script>
<template>
  <div ref="host" class="trend">
    <svg
      width="100%"
      :height="height"
      tabindex="0"
      role="slider"
      :aria-label="label"
      :aria-valuenow="year"
      :aria-valuemin="1900"
      :aria-valuemax="end"
      @pointermove="point"
      @pointerdown="down"
      @pointerup="up"
      @pointerleave="emit('hover', null)"
      @pointercancel="emit('hover', null)"
    >
      <g v-for="(v, i) in axis.ticks" :key="i">
        <line :x1="axis.left" :x2="axis.right" :y1="y(v)" :y2="y(v)" stroke="#d6dfd9" />
        <text :x="axis.left - 8" :y="y(v) + 4" text-anchor="end">{{ axis.labels[i] }}</text>
      </g>
      <text v-for="t in axis.years" :key="t" :x="x(t)" :y="height - 8" text-anchor="middle">
        {{ t }}{{ t === 2026 ? "*" : "" }}
      </text>
      <g v-for="{ s, path } in lines" :key="s.n" :opacity="active == null || active === s.n ? 1 : 0.12">
        <path
          :d="path"
          fill="none"
          stroke-linejoin="round"
          stroke-linecap="round"
          :stroke="s.styles.color"
          :stroke-dasharray="s.styles.dash"
          :stroke-width="active === s.n ? 3.4 : series.length === 1 ? 2.6 : 1.8"
        />
        <path
          v-if="s.values[year - 1900] != null"
          :transform="'translate(' + x(year) + ' ' + y(s.values[year - 1900]!) + ')'"
          :fill="s.styles.color"
          stroke="#fff"
          :d="shapes[s.styles.shape]"
        />
      </g>
      <line :x1="x(year)" :x2="x(year)" y1="16" :y2="height - 32" stroke="#37515a" stroke-dasharray="3 3" />
    </svg>
  </div>
</template>
<style scoped>
.trend svg {
  display: block;
  cursor: crosshair;
  touch-action: pan-y;
}
text {
  font:
    14px "Segoe UI",
    sans-serif;
  fill: #435862;
}
</style>
