import type { PlayerBuildSnapshot } from "$lib/bindings";
import { expect, it } from "vitest";
import { buildKey } from "./build-key";

const teammate: PlayerBuildSnapshot = {
  detail: {
    uuid: "9007199254740993",
    name: "栖风",
    classId: 13,
    schoolId: 119,
    abilityScore: null,
    seasonStrength: null,
    equipment: [
      { slot: 200, equipId: 2002018 },
      { slot: 201, equipId: 2011940 },
    ],
    fantasies: [
      { skillId: 11, remodelLevel: 3 },
      { skillId: 12, remodelLevel: 5 },
    ],
    seasonId: 4,
    selfBuffIds: [2207130, 3057520, 3005700],
  },
  talentNodeIds: null,
  templateIds: null,
  factorItemIds: null,
};
const { detail } = teammate;

it("ignores display data, temporary Buffs, other specs and wire ordering", () => {
  const key = buildKey(teammate);
  const other = {
    ...detail,
    name: "别名",
    abilityScore: 38000,
    seasonStrength: 22000,
    equipment: [{ slot: 202, equipId: null }, ...detail.equipment].reverse(),
    fantasies: [...detail.fantasies].reverse(),
    selfBuffIds: [3005700, 3057520, 2207130, 2207130, 3005703, 2200510],
  };
  expect(buildKey({ ...teammate, detail: other })).toBe(key);
  expect(other.fantasies[0]?.skillId).toBe(12);
});

it("distinguishes gear, fantasy stage, confirmed nodes, templates and factors", () => {
  const key = buildKey(teammate);
  for (const change of [
    { schoolId: 120 },
    { seasonId: 3 },
    {
      equipment: [
        { slot: 200, equipId: 2002018 },
        { slot: 201, equipId: 2011904 },
      ],
    },
    { fantasies: [{ skillId: 11, remodelLevel: 4 }, detail.fantasies[1]!] },
    { selfBuffIds: [2207120, 3057520, 3005700] },
    { selfBuffIds: [2207130, 3057520, 3002410] },
    { selfBuffIds: [2207130, 3059280, 3005700] },
  ]) {
    expect(
      buildKey({ ...teammate, detail: { ...detail, ...change } }),
    ).not.toBe(key);
  }
});

it("groups direct local data by spec nodes and equipped item grades", () => {
  const local = {
    detail,
    talentNodeIds: [2401, 2405],
    templateIds: [13],
    factorItemIds: [20031181, 20031203],
  };
  const key = buildKey(local);
  expect(
    buildKey({
      ...local,
      detail: { ...detail, selfBuffIds: [] },
      talentNodeIds: [2405, 2401, 23248],
      factorItemIds: [20031203, 20031181],
    }),
  ).toBe(key);
  expect(buildKey({ ...local, talentNodeIds: [2401, 2402] })).not.toBe(key);
  expect(buildKey({ ...local, factorItemIds: [20031182, 20031203] })).not.toBe(
    key,
  );
  expect(buildKey({ ...local, templateIds: [16] })).not.toBe(key);
});
