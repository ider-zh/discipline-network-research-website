import { historyBase, type Direction } from "./openAlexHistory";

export const operators = { structure: "结构熵", normalized: "标准结构熵", degree: "度分布熵" };
export type Operator = keyof typeof operators;
export const operatorUrl = (metric: Operator, direction: Direction) =>
  historyBase + "operators/" + metric + "/" + direction + ".json";