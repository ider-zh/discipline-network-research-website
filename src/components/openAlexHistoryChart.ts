import type { EChartsCoreOption } from "echarts/core";
import { lineChartOption, type LineSeries } from "../charting";

export function historyLineOption(years: number[], series: LineSeries[], label: string): EChartsCoreOption {
  const chart = lineChartOption(years, series, label, "年");
  const toolbox = chart.toolbox as Record<string, unknown>;
  return {
    ...chart,
    animation: false,
    legend: { type: "scroll", left: 8, right: 8, top: 8, show: series.length > 1 },
    toolbox: { ...toolbox, top: series.length > 1 ? 39 : 8 },
    grid: { left: 12, right: 32, top: series.length > 1 ? 94 : 60, bottom: 54, containLabel: true },
    tooltip: { trigger: "axis", confine: true },
    color: ["#087865", "#d45d26", "#405ab3", "#875eb6", "#a07929"],
  };
}