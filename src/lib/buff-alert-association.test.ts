import { buffPanelFixture } from "$lib/monster-buff-panels.fixture";
import { describe, expect, it } from "vitest";
import {
  pruneMonsterBuffAlerts,
  pruneSkillBuffAlerts,
} from "./buff-alert-association";
import { getBuffIdsByCategory } from "./config/buff-name-table";
import {
  createDefaultBuffAlertRule,
  createDefaultBuffGroup,
  createDefaultCustomPanelGroup,
  createDefaultMonsterMonitorProfile,
  createDefaultSkillMonitorProfile,
  type BuffAlertMap,
  type SkillMonitorProfile,
} from "./settings-store";
import { getClassConfigs, getResourceCountdownBuffIds } from "./skill-mappings";

function alerts(...ids: number[]): BuffAlertMap {
  return Object.fromEntries(
    ids.map((id) => [String(id), createDefaultBuffAlertRule()]),
  );
}

function skillProfile(
  patch: Partial<SkillMonitorProfile>,
): SkillMonitorProfile {
  return { ...createDefaultSkillMonitorProfile("test"), ...patch };
}

describe("pruneSkillBuffAlerts", () => {
  it("keeps the rules of every buff the profile shows by name", () => {
    const food = getBuffIdsByCategory("food")[0]!;
    const profile = skillProfile({
      monitoredBuffIds: [1],
      monitoredBuffCategories: ["food"],
      buffPriorityIds: [2],
      buffGroups: [
        // Kept whatever the group's "monitor all" switch says.
        { ...createDefaultBuffGroup("A", 1), buffIds: [3], monitorAll: true },
      ],
      customPanelGroups: [
        {
          ...createDefaultCustomPanelGroup(),
          entries: [
            {
              id: "e",
              sourceType: "buff",
              sourceId: 4,
              label: "",
              format: "timer",
            },
          ],
        },
      ],
      buffAlerts: alerts(1, 2, 3, 4, food),
    });
    expect(pruneSkillBuffAlerts(profile)).toBe(profile);
  });

  it("keeps a class resource countdown buff's rule", () => {
    const classKey = getClassConfigs()
      .map((config) => config.classKey)
      .find((key) => getResourceCountdownBuffIds(key).length > 0)!;
    const countdown = getResourceCountdownBuffIds(classKey)[0]!;
    const profile = skillProfile({
      selectedClass: classKey,
      buffAlerts: alerts(countdown),
    });
    expect(pruneSkillBuffAlerts(profile)).toBe(profile);
  });

  it("drops the rules of buffs shown nowhere any more", () => {
    const profile = skillProfile({
      monitoredBuffIds: [1],
      customPanelGroups: [],
      buffAlerts: alerts(1, 9),
    });
    expect(Object.keys(pruneSkillBuffAlerts(profile).buffAlerts ?? {})).toEqual(
      ["1"],
    );
  });

  it("ignores coverage watches", () => {
    const profile = skillProfile({
      buffCoverageEntries: [
        { id: "c", buffId: 7, label: "", showInLive: true },
      ],
      buffAlerts: alerts(7),
    });
    expect(pruneSkillBuffAlerts(profile).buffAlerts).toEqual({});
  });
});

describe("pruneMonsterBuffAlerts", () => {
  it("keeps the rules of watched buffs and drops the rest", () => {
    const monster = {
      ...createDefaultMonsterMonitorProfile("test"),
      monsterBuffPanels: buffPanelFixture([1], [2]),
      buffAlerts: alerts(1, 2, 3),
    };
    expect(Object.keys(pruneMonsterBuffAlerts(monster).buffAlerts)).toEqual([
      "1",
      "2",
    ]);
  });

  it("keeps every rule while all self-applied buffs are watched", () => {
    const monster = {
      ...createDefaultMonsterMonitorProfile("test"),
      selfAppliedMonitorAll: true,
      buffAlerts: alerts(3),
    };
    expect(pruneMonsterBuffAlerts(monster)).toBe(monster);
  });
});
