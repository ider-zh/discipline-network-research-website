import entries from "./metrics.json";
import { charts } from "../data/v2Charts";
import { legacyCharts } from "./legacy";

export const languages = ["zh", "en", "ja"] as const;
export type Language = (typeof languages)[number];
export const translator = (language: Language) => (words: string) =>
  words.split("|")[languages.indexOf(language)] ?? words.split("|")[0];
export const topics = [
  "growth",
  "classification",
  "citation",
  "distance",
  "structure",
  "disruption",
  "content",
];
export const headings = [
  "增长与构成|Growth & composition|規模と構成",
  "学科归属|Classification|分野分類",
  "学科引用|Citation flows|分野間の引用",
  "距离与路径|Distance & paths|距離と経路",
  "结构与分布|Structure & distribution|構造と分布",
  "颠覆性|Disruption|破壊性",
  "内容与作者|Content & authors|内容と著者",
];
export const datasets: Record<string, string> = {
  openalex: "OpenAlex",
  wikipedia: "Wikipedia",
  mag: "Microsoft Academic Graph",
  wos: "Web of Science",
  cross: "跨数据库|Cross-dataset|データベース横断",
};
export const metrics = entries.map((entry, i) => ({
  ...entry,
  order: String(i + 1).padStart(2, "0"),
  spec: charts.find((c) => c.id === entry.id)!,
}));
export type Metric = (typeof metrics)[number];
export const normalized = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s·_–-]/g, "");
export const archived = (ds: string) => ["cross", "mag", "wos"].includes(ds);
export function directory(lang: Language) {
  const i = languages.indexOf(lang);
  const annual = metrics.map((m) => ({
    id: m.id,
    dataset: "openalex",
    topic: topics[m.category],
    path: "/" + lang + "/charts/openalex/" + m.id,
    name: m.titles[i],
    note: m.notes[i],
    terms: [m.aliases, ...m.titles, ...m.notes],
    year: m.id === "cd" ? "1900–2020" : "1900–2026*",
  }));
  return [
    ...annual,
    ...legacyCharts.map((c) => ({
      ...c,
      path: archived(c.dataset) ? "/" + lang + "/charts/archive/" + c.id : c.path,
      name: c.title[lang],
      note: c.description[lang],
      terms: [...Object.values(c.title), ...Object.values(c.description)],
      year: "",
    })),
  ];
}
export function search(lang: Language, q: string, dataset = "", topic = "") {
  const words = normalized(q);
  return directory(lang)
    .filter((m) => (!dataset || dataset === m.dataset) && (!topic || topic === m.topic))
    .map((m) => {
      const fields = [
        m.id,
        m.name,
        ...m.terms,
        m.dataset,
        datasets[m.dataset],
        headings[topics.indexOf(m.topic)],
        m.path,
      ]
        .filter(Boolean)
        .map(normalized);
      const score =
        words === "gd" || words === "cd5"
          ? m.id === (words === "gd" ? "gd" : "cd")
            ? 4
            : 0
          : fields.includes(words)
            ? 3
            : fields.some((s) => s.startsWith(words))
              ? 2
              : fields.some((s) => s.includes(words))
                ? 1
                : 0;
      return { ...m, score };
    })
    .filter((m) => m.score)
    .sort((a, b) => b.score - a.score);
}
