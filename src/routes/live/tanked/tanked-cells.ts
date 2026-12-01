import { formatNumber } from "$lib/i18n/index.svelte";
import { BASE_RATE_KEYS, type LiveCellSpec } from "../meter-table/cell-spec";

/** Taken per second keeps one decimal when not shortened. */
export function formatTakenPerSecond(value: number): string {
  return formatNumber(value, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

/** Shared by the taken overview and its per-monster breakdown. */
export const TANKED_CELL_SPEC: LiveCellSpec = {
  amounts: {
    totalDmg: (value) => formatNumber(value),
    dps: formatTakenPerSecond,
  },
  rates: [...BASE_RATE_KEYS, "blockRate", "luckyBlockRate"],
};
