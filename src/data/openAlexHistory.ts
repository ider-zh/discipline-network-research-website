import { ref, shallowRef, watch } from "vue";
import { loadJson } from "../data";

export const historyBase = "/data/openalex/history-v1/";
export const foundationPath = "/charts/openalex-foundations";
export const growthLabels = {
  node: "累计节点", edge: "累计引用边", fos: "累计学科",
  node_dx: "节点年增量", edge_dx: "引用边年增量", fos_dx: "学科年增量",
};
export type GrowthKey = keyof typeof growthLabels;
export type Growth = Record<GrowthKey, { title: string; years: number[]; values: number[] }>;
export const growthUrl = historyBase + "base/growth.json";
export const directions = { In: "入度", Out: "出度", Undirected: "无向" };
export type Direction = keyof typeof directions;
export type HistorySeries = { years: number[]; series: Record<string, number[]> };
export const sizeUrl = (direction: Direction) => historyBase + "base/size/" + direction + ".json";

export function validKey<T extends string>(value: unknown, options: Record<T, string>, fallback: T): T {
  return typeof value === "string" && Object.hasOwn(options, value) ? value as T : fallback;
}

// A failed or superseded request must never leave the previous direction visible.
export function useArchiveFile<T>(source: () => string | undefined) {
  const data = shallowRef<T>();
  const error = ref("");
  const loading = ref(false);
  watch(source, async (url, _, cleanup) => {
    data.value = undefined;
    error.value = "";
    loading.value = !!url;
    if (!url) return;
    let current = true;
    cleanup(() => { current = false; });
    try {
      const result = await loadJson<T>(url);
      if (current) data.value = result;
    } catch (reason) {
      if (current) error.value = reason instanceof Error ? reason.message : "读取失败";
    } finally {
      if (current) loading.value = false;
    }
  }, { immediate: true });
  return { data, error, loading };
}

export function availableSubjects(requested: string[], available: string[]) {
  const matches = requested.filter(subject => available.includes(subject));
  if (matches.length) return [...new Set(matches)];
  return ["Mathematics", "Materials science"].filter(subject => available.includes(subject));
}

export function nodeCount(data: HistorySeries | undefined, subject: string, year: number) {
  return data?.series[subject]?.[data.years.indexOf(year)];
}