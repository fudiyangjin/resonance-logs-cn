/**
 * @file Where a monitor profile shows each buff, for the buff settings
 * hubs: one row per buff, labelled with the places it appears. A buff picked
 * through a category is not listed one by one (the category is).
 */
import { ensureCustomPanelGroups } from "$lib/custom-panel-utils";
import type {
  MonsterMonitorConfig,
  SkillMonitorProfile,
} from "$lib/settings-store";
import {
  getResourceCountdownBuffIds,
  getResourceStackRingBuffIds,
} from "$lib/skill-mappings";

export type BuffUsage =
  /** An icon of its own (individual mode). */
  | { kind: "icon"; active: boolean }
  /** A buff group's grid (grouped mode); `index` names an unnamed group. */
  | { kind: "group"; name: string; index: number; active: boolean }
  /** A custom panel row; `index` names an unnamed panel. */
  | { kind: "panel"; name: string; index: number }
  | { kind: "coverage" }
  /** Drawn by the class resource panel. */
  | { kind: "resource" }
  | { kind: "pinned" };

/** Every buff `profile` shows by id, with the places it shows in. A usage
 * is `active` when it belongs to the buff display mode in use. */
export function skillBuffUsages(
  profile: SkillMonitorProfile,
): Map<number, BuffUsage[]> {
  const usages = new Map<number, BuffUsage[]>();
  const add = (buffId: number, usage: BuffUsage) => {
    const list = usages.get(buffId);
    if (list) list.push(usage);
    else usages.set(buffId, [usage]);
  };
  const grouped = profile.buffDisplayMode === "grouped";

  for (const buffId of profile.monitoredBuffIds ?? []) {
    add(buffId, { kind: "icon", active: !grouped });
  }
  (profile.buffGroups ?? []).forEach((group, index) => {
    for (const buffId of group.buffIds) {
      add(buffId, { kind: "group", name: group.name, index, active: grouped });
    }
  });
  ensureCustomPanelGroups(profile)
    .filter((group) => group.kind === "manual")
    .forEach((group, index) => {
      for (const entry of group.entries) {
        if (entry.sourceType !== "buff") continue;
        add(entry.sourceId, { kind: "panel", name: group.name, index });
      }
    });
  for (const entry of profile.buffCoverageEntries ?? []) {
    add(entry.buffId, { kind: "coverage" });
  }
  for (const buffId of [
    ...getResourceCountdownBuffIds(profile.selectedClass),
    ...getResourceStackRingBuffIds(profile.selectedClass),
  ]) {
    add(buffId, { kind: "resource" });
  }
  for (const buffId of profile.buffPriorityIds ?? []) {
    add(buffId, { kind: "pinned" });
  }
  return usages;
}

export type MonsterBuffUsage = "self" | "global" | "teammate" | "pinned";

/** Every buff the monster monitor lists, with the lists it is in. */
export function monsterBuffUsages(
  monster: Pick<
    MonsterMonitorConfig,
    "monsterBuffPanels" | "teammateBuffIds" | "buffPriorityIds"
  >,
): Map<number, MonsterBuffUsage[]> {
  const usages = new Map<number, MonsterBuffUsage[]>();
  const add = (ids: readonly number[] | undefined, usage: MonsterBuffUsage) => {
    for (const buffId of ids ?? []) {
      usages.set(buffId, [...(usages.get(buffId) ?? []), usage]);
    }
  };
  for (const panel of monster.monsterBuffPanels) {
    for (const entry of panel.entries) add([entry.buffId], entry.scope);
  }
  add(monster.teammateBuffIds, "teammate");
  add(monster.buffPriorityIds, "pinned");
  return usages;
}
