import { describe, expect, it } from "vitest";
import { getBuffIdsByCategory } from "./config/buff-name-table";
import {
  createDefaultBuffGroup,
  createDefaultSkillMonitorProfile,
  type SkillMonitorProfile,
} from "./settings-store";
import {
  groupHasCategory,
  setIconCatchAll,
  toggleCategoryInGroup,
  togglePinnedBuff,
} from "./skill-buff-display";

function profile(patch: Partial<SkillMonitorProfile> = {}) {
  return { ...createDefaultSkillMonitorProfile("test"), ...patch };
}

describe("toggleCategoryInGroup", () => {
  it("adds every buff of the category, then removes them all", () => {
    const food = getBuffIdsByCategory("food");
    const start = profile({
      buffGroups: [
        { ...createDefaultBuffGroup("A", 1), id: "a", buffIds: [1] },
      ],
    });
    const added = toggleCategoryInGroup(start, "a", "food");
    expect(groupHasCategory(added.buffGroups[0]!, "food")).toBe(true);
    expect(added.buffGroups[0]!.buffIds.slice(0, 1)).toEqual([1]);
    const removed = toggleCategoryInGroup(added, "a", "food");
    expect(removed.buffGroups[0]!.buffIds).toEqual([1]);
    expect(food.length).toBeGreaterThan(0);
  });
});

describe("togglePinnedBuff", () => {
  it("pins after the other pins and unpins", () => {
    const pinned = togglePinnedBuff(profile({ buffPriorityIds: [5] }), 7);
    expect(pinned.buffPriorityIds).toEqual([5, 7]);
    expect(togglePinnedBuff(pinned, 5).buffPriorityIds).toEqual([7]);
  });
});

describe("setIconCatchAll", () => {
  it("creates the catch-all grid once and forgets it when off", () => {
    const on = setIconCatchAll(profile(), true);
    expect(on.individualMonitorAllGroup?.monitorAll).toBe(true);
    expect(setIconCatchAll(on, true)).toBe(on);
    expect(setIconCatchAll(on, false).individualMonitorAllGroup).toBeNull();
  });
});
