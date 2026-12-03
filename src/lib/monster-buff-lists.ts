/**
 * @file The monster monitor's two target buff lists: buffs the player
 * applied ("self") and buffs anyone applied ("global"). A buff sits in one
 * of them at most. Pins, alert rules and voice bindings are kept or pruned
 * by the write path (`profile-associations.ts`), not here.
 */
import { toggle } from "./list-ops";
import type { MonsterMonitorConfig } from "./settings-store";

export type MonsterBuffList = "self" | "global";

type Lists = Pick<
  MonsterMonitorConfig,
  "monitoredBuffIds" | "selfAppliedBuffIds"
>;

/** The list `buffId` sits in, if any. */
export function monsterBuffListOf(
  lists: Lists,
  buffId: number,
): MonsterBuffList | null {
  if (lists.selfAppliedBuffIds.includes(buffId)) return "self";
  if (lists.monitoredBuffIds.includes(buffId)) return "global";
  return null;
}

/** Adds `buffId` to `list` (moving it out of the other one), or takes it
 * out when it is already there. */
export function toggleMonsterBuff(
  lists: Lists,
  buffId: number,
  list: MonsterBuffList,
): Lists {
  const self = lists.selfAppliedBuffIds.filter((id) => id !== buffId);
  const global = lists.monitoredBuffIds.filter((id) => id !== buffId);
  return list === "self"
    ? {
        selfAppliedBuffIds: toggle(lists.selfAppliedBuffIds, buffId),
        monitoredBuffIds: global,
      }
    : {
        selfAppliedBuffIds: self,
        monitoredBuffIds: toggle(lists.monitoredBuffIds, buffId),
      };
}
