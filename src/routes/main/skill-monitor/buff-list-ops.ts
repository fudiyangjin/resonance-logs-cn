/**
 * @file Pure list edits behind the skill-monitor buff settings: id
 * de-duplication, moving one id up or down, and the priority list a group
 * may keep.
 */
import type { BuffGroup } from "$lib/settings-store";

export function uniqueIds(ids: number[]): number[] {
  return Array.from(new Set(ids));
}

/** Swaps `item` with its neighbour; unchanged at either end or when absent. */
export function moveItem(
  ids: number[],
  item: number,
  direction: "up" | "down",
): number[] {
  const idx = ids.indexOf(item);
  if (idx === -1) return ids;
  const target = direction === "up" ? idx - 1 : idx + 1;
  if (target < 0 || target >= ids.length) return ids;
  const next = [...ids];
  const temp = next[idx];
  const targetValue = next[target];
  if (temp === undefined || targetValue === undefined) return ids;
  next[idx] = targetValue;
  next[target] = temp;
  return next;
}

/** A group's priorities, limited to its own buffs unless it monitors all. */
export function normalizeGroupPriorityIds(group: BuffGroup): number[] {
  if (group.monitorAll) {
    return uniqueIds(group.priorityBuffIds ?? []);
  }
  const inGroup = new Set(group.buffIds);
  return uniqueIds(
    (group.priorityBuffIds ?? []).filter((id) => inGroup.has(id)),
  );
}
