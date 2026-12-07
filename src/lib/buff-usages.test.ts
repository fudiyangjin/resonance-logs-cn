import { buffPanelFixture } from "$lib/monster-buff-panels.fixture";
import { describe, expect, it } from "vitest";
import {
  createDefaultBuffGroup,
  createDefaultCustomPanelGroup,
  createDefaultSkillMonitorProfile,
} from "./settings-store";
import { monsterBuffUsages, skillBuffUsages } from "./buff-usages";

describe("skillBuffUsages", () => {
  it("lists each place a buff shows in, marking the inactive mode", () => {
    const profile = {
      ...createDefaultSkillMonitorProfile("test"),
      buffDisplayMode: "grouped" as const,
      monitoredBuffIds: [1],
      buffGroups: [{ ...createDefaultBuffGroup("A", 1), buffIds: [1, 2] }],
      customPanelGroups: [
        {
          ...createDefaultCustomPanelGroup("P", 1),
          entries: [
            {
              id: "e",
              sourceType: "buff" as const,
              sourceId: 3,
              label: "",
              format: "timer" as const,
            },
          ],
        },
      ],
      buffCoverageEntries: [
        { id: "c", buffId: 2, label: "", showInLive: true },
      ],
      buffPriorityIds: [9],
    };
    const usages = skillBuffUsages(profile);
    expect(usages.get(1)).toEqual([
      { kind: "icon", active: false },
      { kind: "group", name: "A", index: 0, active: true },
    ]);
    expect(usages.get(2)?.map((usage) => usage.kind)).toEqual([
      "group",
      "coverage",
    ]);
    expect(usages.get(3)).toEqual([{ kind: "panel", name: "P", index: 0 }]);
    expect(usages.get(9)).toEqual([{ kind: "pinned" }]);
  });

  it("lists the class resource buffs, the stack ring's included", () => {
    const usages = skillBuffUsages({
      ...createDefaultSkillMonitorProfile("test"),
      selectedClass: "stormblade",
    });
    expect(usages.get(2200602)).toEqual([{ kind: "resource" }]);
    expect(usages.get(2200601)).toEqual([{ kind: "resource" }]);
  });
});

describe("monsterBuffUsages", () => {
  it("lists each monster monitor list a buff is in", () => {
    const usages = monsterBuffUsages({
      monsterBuffPanels: buffPanelFixture([2], [1]),
      teammateBuffIds: [1],
      buffPriorityIds: [2],
    });
    expect(usages.get(1)).toEqual(["self", "teammate"]);
    expect(usages.get(2)).toEqual(["global", "pinned"]);
  });
});
