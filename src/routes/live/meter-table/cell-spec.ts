/**
 * @file How each column of a live player table renders its value: amounts
 * follow the "shorten" switch, shares and rates are percentages, the rest
 * use the column's own formatter.
 */

export type LiveCellKind = "amount" | "share" | "rate" | "format";

export type LiveCellSpec = {
  /** Amount columns; the formatter is used when not shortened (`null` = the column's). */
  amounts: Readonly<Record<string, ((value: number) => string) | null>>;
  rates: readonly string[];
};

export function liveCellKind(spec: LiveCellSpec, key: string): LiveCellKind {
  if (key === "dmgPct") return "share";
  if (spec.rates.includes(key)) return "rate";
  if (key in spec.amounts) return "amount";
  return "format";
}

export const BASE_RATE_KEYS = [
  "critRate",
  "critDmgRate",
  "luckyRate",
  "luckyDmgRate",
] as const;
