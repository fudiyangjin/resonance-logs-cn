import { expect, it } from "vitest";
import type { RecentPlayerBuild } from "$lib/bindings";
import { groupBuilds } from "./history";

function encounter(id: number, earring = 2050001): RecentPlayerBuild {
  return {
    encounterId: id,
    displayIndex: id,
    uid: 1234,
    distribution: "bpsr",
    capturedAtMs: id * 1000,
    snapshot: {
      detail: {
        uuid: "80871424",
        name: "栖风",
        classId: 13,
        schoolId: 119,
        abilityScore: 10000 + id,
        seasonStrength: null,
        seasonId: 4,
        equipment: [{ slot: 205, equipId: earring }],
        fantasies: [],
        selfBuffIds: [2207130, 990000 + id],
      },
      talentNodeIds: null,
      factorItemIds: null,
      templateIds: null,
    },
  };
}

it("keeps the latest instance of each build and its encounter links in newest-first order", () => {
  // Encounter 5 has only equipment and is excluded by the repository.
  const records = [
    encounter(4, 2050002),
    encounter(3),
    encounter(2),
    encounter(1),
  ];
  const groups = groupBuilds(records);
  expect(groups.map((g) => g.encounters.map((e) => e.encounterId))).toEqual([
    [4],
    [3, 2, 1],
  ]);
  expect(groups[1]?.latest).toBe(records[1]);
  expect(groupBuilds(records.slice(2))[0]?.latest.capturedAtMs).toBe(2000);
  expect(groupBuilds([])).toEqual([]);
});

it("retains the global display number independently of the database ID and group order", () => {
  const records = [
    { ...encounter(19), displayIndex: 7 },
    { ...encounter(12), displayIndex: 2 },
  ];
  expect(groupBuilds(records)[0]?.encounters).toEqual([
    { encounterId: 19, displayIndex: 7, capturedAtMs: 19000 },
    { encounterId: 12, displayIndex: 2, capturedAtMs: 12000 },
  ]);
});

it("keeps the latest observation without pooling buffs or backfilling a missing encounter", () => {
  const first = encounter(1);
  const latest = encounter(2);
  for (const entry of [first, latest]) {
    entry.snapshot.detail.imprints = {
      source: "observed",
      entries: [{ groupId: 203, quality: 4, count: entry.encounterId }],
    };
  }
  const groups = groupBuilds([latest, first]);
  expect(groups).toHaveLength(1);
  expect(groups[0]?.latest.snapshot.detail.imprints?.entries[0]?.count).toBe(2);
  const unknown = groupBuilds([encounter(3), latest, first]);
  expect(unknown).toHaveLength(1);
  expect(unknown[0]?.latest.snapshot.detail.imprints).toBeUndefined();
});
