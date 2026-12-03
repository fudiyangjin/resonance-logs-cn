import { describe, expect, it } from "vitest";
import { monsterBuffListOf, toggleMonsterBuff } from "./monster-buff-lists";

describe("toggleMonsterBuff", () => {
  it("moves a buff between the lists and takes it out on a second toggle", () => {
    const start = { selfAppliedBuffIds: [1], monitoredBuffIds: [2] };
    const moved = toggleMonsterBuff(start, 2, "self");
    expect(moved).toEqual({ selfAppliedBuffIds: [1, 2], monitoredBuffIds: [] });
    expect(monsterBuffListOf(moved, 2)).toBe("self");
    const removed = toggleMonsterBuff(moved, 2, "self");
    expect(monsterBuffListOf(removed, 2)).toBeNull();
  });
});
