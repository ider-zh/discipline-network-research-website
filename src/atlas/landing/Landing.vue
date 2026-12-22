<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { RouterLink } from "vue-router";
import seriesJson from "./data/landing-series.json";
import { copyFor, type Lang } from "./copy/landingCopy";

const props = defineProps<{
  lang: Lang;
}>();

type BilingualLabel = Record<Lang, string>;
type RawSeries = {
  id: string;
  label: BilingualLabel;
  values: (number | null)[];
};
type LandingSeriesData = {
  datasetId: string;
  chartId: string;
  version: string;
  snapshot: string;
  years: number[];
  partialYear: number;
  unit: string;
  group: { id: number; includeXpac: boolean; cleanTypes: boolean };
  classification: { system: string; level: string; levels: string[]; threshold: number };
  series: RawSeries[];
  totals: {
    works: number;
    edges: number;
    works2025: number;
    edges2025: number;
    pre1900Works: number;
    pre1900Edges: number;
    yearMissingWorks: number;
    yearMissingEdges: number;
    futureWorks: number;
    futureEdges: number;
    disciplines: number;
    years: number;
  };
  provenance: Record<string, string>;
};

const data = seriesJson as unknown as LandingSeriesData;
const t = computed(() => copyFor(props.lang));

const seriesPalette = [
  { line: "#00665b", tint: "#dcebe5" },
  { line: "#973363", tint: "#f0dfe6" },
  { line: "#3957a0", tint: "#dfe4f2" },
  { line: "#bd4b1e", tint: "#f4e2d8" },
] as const;
const seriesDash = ["", "8 5", "2 5", "11 4 2 4"] as const;
const seriesShape = ["circle", "square", "triangle", "diamond"] as const;

function lastKnown(values: (number | null)[]): number {
  for (let i = values.length - 1; i >= 0; i -= 1) {
    const value = values[i];
    if (value !== null && Number.isFinite(value)) return value;
  }
  return 0;
}

const ranked = computed(() =>
  [...data.series].sort((a, b) => lastKnown(b.values) - lastKnown(a.values)),
);

const chartSeries = computed(() =>
  ranked.value.slice(0, 4).map((item, index) => ({
    id: item.id,
    text: item.label[props.lang],
    values: item.values,
    color: seriesPalette[index].line,
    tint: seriesPalette[index].tint,
    dash: seriesDash[index],
    shape: seriesShape[index],
  })),
);

const visibleIds = ref(new Set(chartSeries.value.map((item) => item.id)));
const visibleSeries = computed(() =>
  chartSeries.value.filter((item) => visibleIds.value.has(item.id)),
);

function isVisible(id: string): boolean {
  return visibleIds.value.has(id);
}

function toggleSeries(id: string): void {
  const next = new Set(visibleIds.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  visibleIds.value = next;
}

const years = data.years;
const partialYear = data.partialYear;
const lastIndex = years.length - 1;
const partialIndex = years.indexOf(data.partialYear);
const lockedIndex = ref(lastIndex);
const hoverIndex = ref<number | null>(null);
const activeIndex = computed(() => hoverIndex.value ?? lockedIndex.value);
const rankedLegend=computed(()=>[...chartSeries.value].sort((a,b)=>Number(isVisible(b.id))-Number(isVisible(a.id))||(b.values[activeIndex.value]??-1)-(a.values[activeIndex.value]??-1)||Number(a.id)-Number(b.id)))
const activeYear = computed(() => years[activeIndex.value]);
const lockedYear = computed(() => years[lockedIndex.value]);
const solidEnd = partialIndex > 0 ? partialIndex - 1 : lastIndex;

function clampIndex(index: number): number {
  return Math.min(lastIndex, Math.max(0, index));
}

function setLocked(index: number): void {
  lockedIndex.value = clampIndex(index);
  hoverIndex.value = null;
}

function onRangeInput(event: Event): void {
  setLocked(Number((event.target as HTMLInputElement).value));
}

const numberFormat = computed(
  () =>
    new Intl.NumberFormat(t.value.numberLocale, {
      maximumFractionDigits: 0,
      useGrouping: true,
    }),
);

function fmt(value: number | null | undefined): string {
  return value === null || value === undefined || !Number.isFinite(value)
    ? "—"
    : numberFormat.value.format(value);
}

const worksValue = computed(() => fmt(data.totals.works));
const edgesValue = computed(() => fmt(data.totals.edges));
const disciplinesValue = computed(() => fmt(data.totals.disciplines));
const yearsValue = computed(() => fmt(data.totals.years));

const basePath = computed(() => `/${props.lang}`);
const atlasHref = computed(() => `${basePath.value}/datasets/openalex`);
const searchHref = computed(() => `${basePath.value}/search`);
const currentReleaseHref = computed(
  () => `${basePath.value}/datasets/openalex/releases/${data.version}`,
);

function datasetHref(query: string): string {
  return basePath.value+"/datasets"+(query==="all"?"":"/"+query.replace("web-of-science","wos").replace("cross-dataset","cross"));
}

function topicHref(query: string): string {
  return basePath.value+"/topics"+(query==="all"?"":"/"+query.replace("attribution","classification"));
}

function localHref(path: string): string {
  if(path.endsWith("-v1"))return "/charts/openalex-foundations"
  if(path==="/charts/openalex-v2")return path
  return `${basePath.value}${path}`;
}

const chartHref = computed(
  () =>
    `${basePath.value}/charts/openalex/population?g=${data.group.id}&layer=c0&v=${data.version}&subjects=${chartSeries.value.map(x=>x.id).join(",")}&hide=${chartSeries.value.filter(x=>!isVisible(x.id)).map(x=>x.id).join(",")}&at=${lockedYear.value}`,
);

function absoluteUrl(path: string): string {
  if (typeof window === "undefined") return path;
  return new URL(path, window.location.origin).toString();
}

// ---------- chart geometry ----------
// Keep one chart unit per CSS pixel, including in narrow split layouts.
const chartHost = ref<HTMLElement>();
const width = ref(600);
let observer: ResizeObserver;
onMounted(() => {
  observer = new ResizeObserver(([entry]) => {
    width.value = Math.floor(entry.contentRect.width);
  });
  width.value = chartHost.value!.clientWidth;
  observer.observe(chartHost.value!);
});
onBeforeUnmount(() => observer.disconnect());
const height = 372;
const pad = { left: 108, right: 12, top: 44, bottom: 56 };
const plotWidth = computed(() => Math.max(1, width.value - pad.left - pad.right));
const plotHeight = height - pad.top - pad.bottom;

function xAt(index: number): number {
  return pad.left + (index / lastIndex) * plotWidth.value;
}

function niceStep(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const exponent = Math.floor(Math.log10(value));
  const fraction = value / 10 ** exponent;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
  return nice * 10 ** exponent;
}

const yMax = computed(() => {
  const values = visibleSeries.value.flatMap((item) => item.values);
  const peak = values.reduce<number>((max, value) => {
    if (value === null || !Number.isFinite(value)) return max;
    return Math.max(max, value);
  }, 0);
  if (peak <= 0) return 1;
  const step = niceStep((peak * 1.04) / 4);
  return Math.ceil((peak * 1.04) / step) * step;
});

const yTicks = computed(() => {
  const step = yMax.value / 4;
  return Array.from({ length: 5 }, (_, index) => index * step);
});

function yAt(value: number): number {
  return pad.top + plotHeight - (value / yMax.value) * plotHeight;
}

function pathFor(
  values: (number | null)[],
  from: number,
  to: number,
): string {
  let path = "";
  let started = false;
  for (let index = from; index <= to; index += 1) {
    const value = values[index];
    if (value === null || !Number.isFinite(value)) {
      started = false;
      continue;
    }
    path += `${started ? "L" : "M"}${xAt(index).toFixed(2)},${yAt(value).toFixed(2)} `;
    started = true;
  }
  return path.trim();
}

const xTickIndexes = computed(() => {
  const wanted = plotWidth.value < 155 ? [0, lastIndex] : plotWidth.value < 325 ? [0, 63, lastIndex] : [0, 25, 50, 75, 100, lastIndex];
  return [...new Set(wanted)].filter((index) => index >= 0 && index <= lastIndex);
});

function yearLabel(index: number): string {
  return index === partialIndex ? `${years[index]}*` : String(years[index]);
}

function valueAt(values: (number | null)[], index: number): number | null {
  return values[index] ?? null;
}

function indexFromEvent(event: PointerEvent): number {
  const target = event.currentTarget as SVGElement;
  const rect = target.getBoundingClientRect();
  const relative = ((event.clientX - rect.left) / rect.width) * width.value;
  const ratio = (relative - pad.left) / plotWidth.value;
  return clampIndex(Math.round(ratio * lastIndex));
}

function onPointerMove(event: PointerEvent): void {
  hoverIndex.value = indexFromEvent(event);
}

function onPointerLeave(): void {
  lockedIndex.value=activeIndex.value
  hoverIndex.value = null;
}

function onChartClick(event: PointerEvent): void {
  setLocked(indexFromEvent(event));
}

const chartAria = computed(() => {
  const summary = visibleSeries.value
    .map((item) => `${item.text}: ${fmt(valueAt(item.values, activeIndex.value))}`)
    .join("; ");
  return `${t.value.chart.title}. ${t.value.chart.selected} ${activeYear.value}. ${summary}. ${t.value.chart.partialNote}`;
});

const readoutAria = computed(() => {
  if (!visibleSeries.value.length) return t.value.chart.allHidden;
  return visibleSeries.value
    .map((item) => `${item.text}: ${fmt(valueAt(item.values, activeIndex.value))}`)
    .join("; ");
});

// ---------- clipboard ----------
type CopyState = "idle" | "copied" | "failed";
const linkCopyState = ref<CopyState>("idle");
const citationCopyState = ref<CopyState>("idle");
let copyTimer: number | undefined;

async function writeClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  if (typeof document === "undefined") return false;
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

function announce(target: typeof linkCopyState, state: CopyState): void {
  target.value = state;
  if (copyTimer) window.clearTimeout(copyTimer);
  copyTimer = window.setTimeout(() => {
    linkCopyState.value = "idle";
    citationCopyState.value = "idle";
  }, 2600);
}

async function copyLink(): Promise<void> {
  const ok = await writeClipboard(absoluteUrl(chartHref.value));
  announce(linkCopyState, ok ? "copied" : "failed");
}

const accessedDate = computed(() =>
  new Intl.DateTimeFormat(t.value.dateLocale, { dateStyle: "long" }).format(new Date()),
);

const citationFull = computed(() => {
  const link = absoluteUrl(chartHref.value);
  if (props.lang === "zh") {
    return `${t.value.citation.text} ${link} 访问日期：${accessedDate.value}`;
  }
  if (props.lang === "ja") {
    return `${t.value.citation.text} ${link} アクセス日：${accessedDate.value}`;
  }
  return `${t.value.citation.text} ${link} Accessed ${accessedDate.value}.`;
});

async function copyCitation(): Promise<void> {
  const ok = await writeClipboard(citationFull.value);
  announce(citationCopyState, ok ? "copied" : "failed");
}

onBeforeUnmount(() => {
  if (copyTimer) window.clearTimeout(copyTimer);
});
</script>

<template>
  <div class="atlas-landing" :lang="lang">
    <section class="atlas-hero" aria-labelledby="atlas-hero-title">
      <div class="atlas-hero-copy">
        <p class="atlas-eyebrow">
          <span class="atlas-eyebrow-mark" aria-hidden="true"></span>
          {{ t.hero.eyebrow }}
        </p>
        <h1 id="atlas-hero-title" class="atlas-display">
          <span>{{ t.hero.titleA }}</span>
          <em>{{ t.hero.titleB }}</em>
        </h1>
        <p class="atlas-lede">{{ t.hero.deck }}</p>

        <div class="atlas-actions">
          <RouterLink class="atlas-button atlas-button-primary" :to="atlasHref">
            {{ t.hero.primary }}
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M3 10h13M11 5l5 5-5 5" />
            </svg>
          </RouterLink>
          <RouterLink class="atlas-button atlas-button-quiet" :to="searchHref">
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <circle cx="8.5" cy="8.5" r="5.2" />
              <path d="m12.4 12.4 4.1 4.1" />
            </svg>
            <span>{{ t.hero.secondary }}</span>
            <small>{{ t.hero.searchHint }}</small>
          </RouterLink>
        </div>

        <div class="atlas-hero-meta">
          <div>
            <span>{{ t.hero.snapshotLabel }}</span>
            <strong>{{ t.hero.snapshotValue }}</strong>
          </div>
          <div>
            <span>{{ t.hero.versionLabel }}</span>
            <strong class="atlas-mono">{{ t.hero.versionValue }}</strong>
          </div>
          <p>{{ t.hero.footnote }}</p>
        </div>
      </div>

      <figure class="atlas-plate" aria-labelledby="atlas-chart-title">
        <div class="atlas-plate-top">
          <p class="atlas-fig">
            <span>{{ t.chart.figure }}</span>
            <span aria-hidden="true">/</span>
            <span>{{ t.chart.kicker }}</span>
          </p>
          <div class="atlas-plate-tools">
            <span class="atlas-badge">OpenAlex V2</span>
            <button class="atlas-text-button" type="button" @click="copyLink">
              {{ linkCopyState === "copied" ? t.chart.copied : t.chart.copy }}
            </button>
          </div>
        </div>

        <h2 id="atlas-chart-title" class="atlas-plate-title">{{ t.chart.title }}</h2>
        <p class="atlas-plate-sub">{{ t.chart.subtitle }}</p>

        <div class="atlas-legend" role="group" :aria-label="t.chart.legend">
          <span class="atlas-legend-label">{{ t.chart.legend }}</span>
          <button
            v-for="item in rankedLegend"
            :key="item.id"
            type="button"
            class="atlas-legend-item"
            :class="{ 'is-off': !isVisible(item.id) }"
            :aria-pressed="isVisible(item.id)"
            :style="{ '--series': item.color, '--series-tint': item.tint }"
            @click="toggleSeries(item.id)"
          >
            <svg class="atlas-legend-line" viewBox="0 0 38 12" aria-hidden="true">
              <line
                x1="1"
                x2="37"
                y1="6"
                y2="6"
                :stroke="item.color"
                stroke-width="2"
                :stroke-dasharray="item.dash"
              />
              <template v-if="item.shape === 'circle'">
                <circle cx="30" cy="6" r="3" :fill="item.color" />
              </template>
              <template v-else-if="item.shape === 'square'">
                <rect x="27" y="3" width="6" height="6" :fill="item.color" />
              </template>
              <template v-else-if="item.shape === 'triangle'">
                <path d="M30 2.4 33.4 9.2H26.6Z" :fill="item.color" />
              </template>
              <template v-else>
                <path d="M30 2.2 34 6l-4 3.8L26 6Z" :fill="item.color" />
              </template>
            </svg>
            <span>{{ item.text }}</span>
          </button>
        </div>

        <div ref="chartHost" class="atlas-chart-wrap">
          <svg
            class="atlas-chart"
            :viewBox="`0 0 ${width} ${height}`"
            role="img"
            :aria-label="chartAria"
            @pointermove="onPointerMove"
            @pointerleave="onPointerLeave"
            @click="onChartClick"
          >
            <title>{{ t.chart.title }}</title>
            <desc>{{ chartAria }}</desc>

            <rect
              v-if="partialIndex > 0"
              :x="xAt(partialIndex - 1)"
              :y="pad.top"
              :width="xAt(partialIndex) - xAt(partialIndex - 1)"
              :height="plotHeight"
              fill="#f2eee3"
              opacity="0.85"
            />

            <g class="atlas-grid" aria-hidden="true">
              <line
                v-for="tick in yTicks"
                :key="`gy-${tick}`"
                :x1="pad.left"
                :x2="width - pad.right"
                :y1="yAt(tick)"
                :y2="yAt(tick)"
              />
              <line
                v-for="index in xTickIndexes"
                :key="`gx-${index}`"
                :x1="xAt(index)"
                :x2="xAt(index)"
                :y1="pad.top"
                :y2="pad.top + plotHeight"
              />
            </g>

            <g class="atlas-axis" aria-hidden="true">
              <text
                v-for="tick in yTicks"
                :key="`ty-${tick}`"
                :x="pad.left - 12"
                :y="yAt(tick)"
                text-anchor="end"
                dominant-baseline="middle"
              >
                {{ fmt(tick) }}
              </text>
              <text
                v-for="index in xTickIndexes"
                :key="`tx-${index}`"
                :x="xAt(index)"
                :y="height - 29"
                :text-anchor="index === 0 ? 'start' : index === lastIndex ? 'end' : 'middle'"
              >
                {{ yearLabel(index) }}
              </text>
              <text :x="pad.left - 12" :y="pad.top - 24" text-anchor="end" class="atlas-axis-unit">
                {{ t.chart.axisUnit }}
              </text>
              <text :x="width - pad.right" :y="height - 6" text-anchor="end" class="atlas-axis-unit">
                {{ t.chart.axisYear }}
              </text>
            </g>

            <g class="atlas-series">
              <g v-for="item in chartSeries" v-show="isVisible(item.id)" :key="item.id">
                <path
                  :d="pathFor(item.values, 0, solidEnd)"
                  fill="none"
                  :stroke="item.color"
                  stroke-width="2.15"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  :stroke-dasharray="item.dash"
                />
                <path
                  v-if="partialIndex > 0"
                  :d="pathFor(item.values, partialIndex - 1, partialIndex)"
                  fill="none"
                  :stroke="item.color"
                  stroke-width="2.15"
                  stroke-linecap="round"
                  stroke-dasharray="5 4"
                />
              </g>
            </g>

            <g v-if="visibleSeries.length" class="atlas-active" aria-hidden="true">
              <line
                :x1="xAt(activeIndex)"
                :x2="xAt(activeIndex)"
                :y1="pad.top"
                :y2="pad.top + plotHeight"
                stroke="#697a78"
                stroke-width="1"
                stroke-dasharray="3 4"
              />
              <g
                v-for="item in visibleSeries"
                :key="`active-${item.id}`"
                :transform="`translate(${xAt(activeIndex)}, ${yAt(valueAt(item.values, activeIndex) ?? 0)})`"
              >
                <circle r="7.5" :fill="item.color" opacity="0.14" />
                <template v-if="item.shape === 'circle'">
                  <circle
                    r="3.8"
                    :fill="item.color"
                    stroke="#fffefa"
                    stroke-width="1.4"
                  />
                </template>
                <template v-else-if="item.shape === 'square'">
                  <rect
                    x="-3.4"
                    y="-3.4"
                    width="6.8"
                    height="6.8"
                    :fill="item.color"
                    stroke="#fffefa"
                    stroke-width="1.4"
                  />
                </template>
                <template v-else-if="item.shape === 'triangle'">
                  <path
                    d="M0,-4.2 4.1,3.2H-4.1Z"
                    :fill="item.color"
                    stroke="#fffefa"
                    stroke-width="1.2"
                  />
                </template>
                <template v-else>
                  <path
                    d="M0,-4.4 4.2,0 0,4.4-4.2,0Z"
                    :fill="item.color"
                    stroke="#fffefa"
                    stroke-width="1.2"
                  />
                </template>
              </g>
            </g>

            <g v-if="activeIndex !== lastIndex" aria-hidden="true">
              <g
                v-for="item in visibleSeries"
                :key="`end-${item.id}`"
                :transform="`translate(${xAt(lastIndex)}, ${yAt(valueAt(item.values, lastIndex) ?? 0)})`"
              >
                <circle r="3" :fill="item.color" stroke="#fffefa" stroke-width="1" />
              </g>
            </g>
          </svg>
        </div>

        <label class="atlas-slider">
          <span>{{ t.chart.yearLabel }}</span>
          <input
            type="range"
            min="0"
            :max="lastIndex"
            step="1"
            :value="lockedIndex"
            :aria-valuetext="String(lockedYear)"
            @input="onRangeInput"
          />
          <output>{{ lockedYear }}</output>
        </label>

        <p class="atlas-hint">{{ t.chart.hint }}</p>

        <div class="atlas-readout">
          <p class="atlas-sr-only" aria-live="polite">{{ readoutAria }}</p>
          <div class="atlas-readout-year">
            <span>{{ t.chart.selected }}</span>
            <strong>{{ activeYear }}</strong>
            <em v-if="activeYear === partialYear">*</em>
            <small>{{ t.chart.readoutCaption }}</small>
          </div>
          <div v-if="visibleSeries.length" class="atlas-readout-grid">
            <div
              v-for="item in visibleSeries"
              :key="`read-${item.id}`"
              class="atlas-readout-item"
            >
              <span class="atlas-readout-key">
                <i :style="{ background: item.color }" aria-hidden="true"></i>
                {{ item.text }}
              </span>
              <strong>{{ fmt(valueAt(item.values, activeIndex)) }}</strong>
            </div>
          </div>
          <p v-else class="atlas-readout-empty">{{ t.chart.allHidden }}</p>
        </div>

        <figcaption class="atlas-notes">
          <p>{{ t.chart.topNote }}</p>
          <p>{{ t.chart.partialNote }} {{ t.chart.missingNote }}</p>
          <div class="atlas-source-line">
            <span>{{ t.chart.source }}</span>
            <RouterLink
              :to="visibleSeries.length === chartSeries.length
                ? { path: basePath + '/charts/openalex/population', query: { at: lockedYear, g: data.group.id } }
                : chartHref"
            >{{ t.chart.open }} →</RouterLink>
          </div>
        </figcaption>

        <details class="atlas-table">
          <summary>{{ t.chart.tableSummary }}</summary>
          <div class="atlas-table-scroll">
            <table>
              <caption>{{ t.chart.tableCaption }}</caption>
              <thead>
                <tr>
                  <th scope="col">{{ t.chart.tableYear }}</th>
                  <th v-for="item in chartSeries" :key="`th-${item.id}`" scope="col">
                    {{ item.text }}
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(year, index) in years" :key="`row-${year}`">
                  <th scope="row">{{ yearLabel(index) }}</th>
                  <td v-for="item in chartSeries" :key="`td-${item.id}-${year}`">
                    {{ fmt(valueAt(item.values, index)) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </details>
      </figure>
    </section>

    <section class="atlas-ledger" :aria-label="t.stats.label">
      <div class="atlas-ledger-cell">
        <strong>{{ worksValue }}</strong>
        <span>{{ t.stats.works }}</span>
      </div>
      <div class="atlas-ledger-cell">
        <strong>{{ edgesValue }}</strong>
        <span>{{ t.stats.citations }}</span>
      </div>
      <div class="atlas-ledger-cell">
        <strong>{{ disciplinesValue }}</strong>
        <span>{{ t.stats.disciplines }}</span>
      </div>
      <div class="atlas-ledger-cell">
        <strong>{{ yearsValue }}</strong>
        <span>{{ t.stats.years }}</span>
      </div>
      <p class="atlas-ledger-note">
        {{ t.stats.caption }}
        <span>{{ t.stats.missing }}</span>
      </p>
    </section>

    <section class="atlas-section atlas-paths" aria-labelledby="atlas-paths-title">
      <header class="atlas-section-head">
        <p class="atlas-eyebrow">{{ t.paths.eyebrow }}</p>
        <h2 id="atlas-paths-title">{{ t.paths.title }}</h2>
        <p class="atlas-section-deck">{{ t.paths.deck }}</p>
      </header>

      <div class="atlas-path-grid">
        <div class="atlas-path-column">
          <div class="atlas-path-heading">
            <h3>{{ t.paths.datasets.title }}</h3>
            <p>{{ t.paths.datasets.deck }}</p>
          </div>
          <div class="atlas-path-list">
            <RouterLink
              v-for="item in t.datasets"
              :key="item.query"
              class="atlas-path-row"
              :to="datasetHref(item.query)"
            >
              <span class="atlas-path-name">{{ item.name }}</span>
              <span class="atlas-path-meta">{{ item.meta }}</span>
              <span class="atlas-status">{{ item.status }}</span>
              <svg class="atlas-row-arrow" viewBox="0 0 20 20" aria-hidden="true">
                <path d="M5 15 15 5M8 5h7v7" />
              </svg>
            </RouterLink>
          </div>
          <RouterLink class="atlas-more-link" :to="datasetHref('all')">
            {{ t.paths.datasets.action }} →
          </RouterLink>
        </div>

        <div class="atlas-path-column">
          <div class="atlas-path-heading">
            <h3>{{ t.paths.topics.title }}</h3>
            <p>{{ t.paths.topics.deck }}</p>
          </div>
          <div class="atlas-path-list">
            <RouterLink
              v-for="item in t.topics"
              :key="item.query"
              class="atlas-path-row atlas-topic-row"
              :to="topicHref(item.query)"
            >
              <span class="atlas-path-name">{{ item.name }}</span>
              <span class="atlas-path-meta">{{ item.question }}</span>
              <span class="atlas-chart-tag">{{ item.chartName }}</span>
              <svg class="atlas-row-arrow" viewBox="0 0 20 20" aria-hidden="true">
                <path d="M5 15 15 5M8 5h7v7" />
              </svg>
            </RouterLink>
          </div>
          <RouterLink class="atlas-more-link" :to="topicHref('all')">
            {{ t.paths.topics.action }} →
          </RouterLink>
        </div>
      </div>
    </section>

    <section class="atlas-section atlas-anatomy" aria-labelledby="atlas-anatomy-title">
      <header class="atlas-section-head atlas-section-head-wide">
        <p class="atlas-eyebrow">{{ t.anatomy.eyebrow }}</p>
        <h2 id="atlas-anatomy-title">{{ t.anatomy.title }}</h2>
        <p class="atlas-section-deck">{{ t.anatomy.deck }}</p>
      </header>
      <ol class="atlas-anatomy-grid">
        <li v-for="item in t.anatomy.items" :key="item.num">
          <span class="atlas-anatomy-num">{{ item.num }}</span>
          <h3>{{ item.title }}</h3>
          <p>{{ item.body }}</p>
        </li>
      </ol>
    </section>

    <section class="atlas-section atlas-releases" aria-labelledby="atlas-releases-title">
      <div class="atlas-release-main">
        <header class="atlas-section-head">
          <p class="atlas-eyebrow">{{ t.releases.eyebrow }}</p>
          <h2 id="atlas-releases-title">{{ t.releases.title }}</h2>
          <p class="atlas-section-deck">{{ t.releases.deck }}</p>
        </header>

        <div class="atlas-current-release">
          <div>
            <span>{{ t.releases.currentLabel }}</span>
            <strong>{{ t.releases.current }}</strong>
            <p>{{ t.releases.currentMeta }}</p>
          </div>
          <RouterLink :to="currentReleaseHref">{{ t.releases.currentLink }} →</RouterLink>
        </div>

        <div class="atlas-release-list">
          <RouterLink
            v-for="row in t.releases.rows"
            :key="row.name"
            class="atlas-release-row"
            :to="localHref(row.path)"
          >
            <span class="atlas-release-name">{{ row.name }}</span>
            <span class="atlas-release-meta">{{ row.meta }}</span>
            <span class="atlas-release-action">{{ row.action }}</span>
          </RouterLink>
        </div>

        <div class="atlas-lineage">
          <span>{{ t.releases.lineage }}</span>
          <p>{{ t.releases.lineageNote }}</p>
        </div>
      </div>

      <aside class="atlas-cite" :aria-label="t.citation.title">
        <p class="atlas-eyebrow">{{ t.citation.eyebrow }}</p>
        <h3>{{ t.citation.title }}</h3>
        <p class="atlas-cite-deck">{{ t.citation.deck }}</p>
        <div class="atlas-cite-box">
          <span>{{ t.citation.label }}</span>
          <p>{{ t.citation.text }}</p>
          <code>{{ chartHref }}</code>
          <p class="atlas-cite-date">{{ t.citation.accessed }} {{ accessedDate }}</p>
        </div>
        <button class="atlas-button atlas-button-primary atlas-cite-button" type="button" @click="copyCitation">
          {{ citationCopyState === "copied" ? t.citation.copied : t.citation.copy }}
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <rect x="7" y="7" width="9" height="9" rx="1" />
            <path d="M13 7V4H4v9h3" />
          </svg>
        </button>
        <p v-if="citationCopyState === 'failed'" class="atlas-copy-error">{{ t.citation.fallback }}</p>
        <p class="atlas-cite-note">{{ t.citation.note }}</p>
      </aside>
    </section>

    <footer class="atlas-footer">
      <div class="atlas-footer-brand">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="5" cy="7" r="2" />
          <circle cx="19" cy="5" r="2" />
          <circle cx="12" cy="19" r="2" />
          <path d="M6.8 7.8 10.7 17M17.2 6.4 13.3 17M7 6h10" />
        </svg>
        <span>{{ t.footer.line }}</span>
      </div>
      <p>{{ t.footer.note }}</p>
    </footer>
  </div>
</template>

<style src="./styles/landing.css"></style>
