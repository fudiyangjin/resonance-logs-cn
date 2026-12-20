/**
 * @file Pure rules shared by the DPS window's player tables (damage,
 * healing, taken, taken-by-monster): sorting, column order, how full a
 * row's bar is and which class color a row may reveal.
 */
import type { LiveHistorySnapshot } from "$lib/history-derived";
import {
  hideBuildIdentity,
  normalizeNameDisplaySetting,
} from "$lib/name-display";

export type LiveSortState = { sortKey: string; sortDesc: boolean };

/** Numeric sort by `sortKey`; rows without a number keep their order. */
export function sortLiveRows<T extends object>(
  rows: readonly T[],
  sort: LiveSortState,
): T[] {
  return [...rows].sort((a, b) => {
    const aVal = (a as Record<string, unknown>)[sort.sortKey] ?? 0;
    const bVal = (b as Record<string, unknown>)[sort.sortKey] ?? 0;
    if (typeof aVal === "number" && typeof bVal === "number") {
      return sort.sortDesc ? bVal - aVal : aVal - bVal;
    }
    return 0;
  });
}

/** Clicking a header: same column flips the direction, a new one starts descending. */
export function nextLiveSort(
  current: LiveSortState,
  key: string,
): LiveSortState {
  return current.sortKey === key
    ? { sortKey: key, sortDesc: !current.sortDesc }
    : { sortKey: key, sortDesc: true };
}

/**
 * Applies a header click to a persisted sort state, writing only the fields
 * that change (every settings write saves the whole file).
 */
export function applyLiveSort(target: LiveSortState, key: string): void {
  const next = nextLiveSort(target, key);
  if (target.sortKey !== next.sortKey) target.sortKey = next.sortKey;
  if (target.sortDesc !== next.sortDesc) target.sortDesc = next.sortDesc;
}

/** Visible columns, in the user's order (unknown keys go first, as before). */
export function orderVisibleColumns<C extends { key: string }>(
  columns: readonly C[],
  isVisible: (key: C["key"]) => boolean,
  order: readonly string[],
): C[] {
  return columns
    .filter((column) => isVisible(column.key))
    .sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
}

/**
 * How full a row's bar is: relative to the top row when `relativeToTop`,
 * otherwise the row's share of the total.
 */
export function rowBarPercent(
  value: number,
  max: number,
  share: number,
  relativeToTop: boolean,
): number {
  if (!relativeToTop) return share;
  return max > 0 ? (value / max) * 100 : 0;
}

export function maxTotal(rows: readonly { totalDmg: number }[]): number {
  return rows.reduce(
    (max, row) => (row.totalDmg > max ? row.totalDmg : max),
    0,
  );
}

/**
 * The class a row may reveal: hidden together with the name, so a hidden
 * player is not identifiable by icon or bar color.
 */
export function revealedClassName(
  className: string,
  isLocalPlayer: boolean,
  showYourName: string,
  showOthersName: string,
): string {
  if (isLocalPlayer) {
    return normalizeNameDisplaySetting(showYourName) !== "Hide Your Name"
      ? className
      : "";
  }
  return normalizeNameDisplaySetting(showOthersName) !== "Hide Others' Name"
    ? className
    : "";
}

/** A hidden class or zero-size icon must not leave an invisible button. */
export function liveBuildTarget(
  history: Pick<LiveHistorySnapshot, "encounterId" | "buildUids"> | null,
  uid: number,
  visibleClass: string,
  iconSize: number,
  nameSetting: string,
) {
  if (!visibleClass || iconSize <= 0 || !history?.buildUids.includes(uid)) {
    return null;
  }
  return {
    encounterId: history.encounterId,
    uid,
    hideName: hideBuildIdentity(nameSetting),
  };
}
