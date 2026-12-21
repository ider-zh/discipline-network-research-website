export const lower = [
  0, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000,
  1000000,
];
export function binTitle(i: number) {
  const next = lower[i + 1],
    start = lower[i];
  return next === undefined ? "≥ " + start : next === start + 1 ? String(start) : start + "–" + (next - 1);
}
export const binIndex = (degree: number) => lower.reduce((j, k, i) => (degree >= k ? i : j), 0);
