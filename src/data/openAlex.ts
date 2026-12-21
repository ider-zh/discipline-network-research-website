import { loadJson } from "../data";

export const base = "/data/openalex/20261014-v1/";
export const layers = { c0: "Concepts · Level 0", c1: "Concepts · Level 1", f: "Topics · Field", s: "Topics · Subfield" };
export type Layer = keyof typeof layers;
export type Summary = {
  stats: Record<string, number>;
  quality: Record<string, number>;
  layers: Record<Layer, Record<string, number>>;
};
export type Discipline = [number, string, number, number, number, number, number, number];
export type Network = { rows: Discipline[]; flows: [number, number, number][] };
export type Distribution = Record<string, [number, number][]>;
export const summary = () => loadJson<Summary>(base + "summary.json");
export const fmt = (n: number) => n.toLocaleString("en-US");

export function partners(network: Network, id: number, inbound: boolean) {
  const names = new Map(network.rows.map(([key, name]) => [key, name]));
  return network.flows
    .filter(([from, to]) => from !== to && (inbound ? to : from) === id)
    .map(([from, to, weight]) => ({ name: names.get(inbound ? from : to), weight }));
}
