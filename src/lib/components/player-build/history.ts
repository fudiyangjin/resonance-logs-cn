import type { HistoryPlayerBuild, RecentPlayerBuild } from "$lib/bindings";
import { buildKey } from "./build-key";

export type EncounterBuildTarget = {
  encounterId: number;
  uid: number;
  name: string;
  isLocalPlayer: boolean;
};

export type BuildGroup = {
  latest: HistoryPlayerBuild;
  encounters: {
    encounterId: number;
    displayIndex: number;
    capturedAtMs: number;
  }[];
};

/** The repository returns eligible snapshots for one player, newest first. */
export function groupBuilds(
  records: readonly RecentPlayerBuild[],
): BuildGroup[] {
  const byKey = new Map<string, BuildGroup>();
  for (const record of records) {
    const key = buildKey(record.snapshot);
    let group = byKey.get(key);
    if (!group) {
      group = { latest: record, encounters: [] };
      byKey.set(key, group);
    }
    const { encounterId, displayIndex, capturedAtMs } = record;
    group.encounters.push({ encounterId, displayIndex, capturedAtMs });
  }
  return [...byKey.values()];
}
