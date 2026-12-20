import type { PlayerBuildSnapshot } from "$lib/bindings";
import { resolveBuild } from "./teammate-detail";

/** Within one player, count each recognized loadout independently of wire order. */
export function buildKey(snapshot: PlayerBuildSnapshot): string {
  const { detail, classId, slots, activeIds, templateIds, factorIds } =
    resolveBuild(snapshot);
  const fantasies = detail.fantasies
    .map(({ skillId, remodelLevel }) => [skillId, remodelLevel] as const)
    .sort(([a], [b]) => a - b);
  return JSON.stringify([
    classId,
    detail.schoolId,
    slots,
    fantasies,
    [...activeIds],
    detail.seasonId,
    templateIds,
    factorIds,
  ]);
}
