import type { PlayerBuildSnapshot } from "$lib/bindings";
import { resolveBuild } from "./teammate-detail";

/** Within one player, count each recognized loadout independently of wire order. */
export function buildKey(snapshot: PlayerBuildSnapshot): string {
  const { detail, classId, slots, activeIds, templateIds, factorIds } =
    resolveBuild(snapshot);
  const fantasies = detail.fantasies
    .map(({ skillId, remodelLevel }) => [skillId, remodelLevel] as const)
    .sort(([a], [b]) => a - b);
  // Only a complete local read distinguishes builds. A confirmed empty
  // loadout still differs from a legacy snapshot without imprint data.
  const imprints =
    detail.imprints?.source === "direct"
      ? detail.imprints.entries
          ?.map(
            ({ groupId, quality, count }) => [groupId, quality, count] as const,
          )
          .sort(([g1, q1], [g2, q2]) => g1 - g2 || q1 - q2)
      : undefined;
  return JSON.stringify([
    classId,
    detail.schoolId,
    slots,
    fantasies,
    [...activeIds],
    detail.seasonId,
    templateIds,
    factorIds,
    ...(imprints ? [imprints] : []),
  ]);
}
