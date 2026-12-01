import { describe, expect, it } from "vitest";
import type { BuffGroup } from "$lib/settings-store";
import {
  moveItem,
  normalizeGroupPriorityIds,
  uniqueIds,
} from "./buff-list-ops";

describe("uniqueIds", () => {
  it("keeps the first occurrence order", () => {
    expect(uniqueIds([3, 1, 3, 2, 1])).toEqual([3, 1, 2]);
  });
});

describe("moveItem", () => {
  it("swaps with the neighbour", () => {
    expect(moveItem([1, 2, 3], 2, "up")).toEqual([2, 1, 3]);
    expect(moveItem([1, 2, 3], 2, "down")).toEqual([1, 3, 2]);
  });

  it("returns the same array at the ends or when absent", () => {
    const ids = [1, 2, 3];
    expect(moveItem(ids, 1, "up")).toBe(ids);
    expect(moveItem(ids, 3, "down")).toBe(ids);
    expect(moveItem(ids, 9, "up")).toBe(ids);
  });
});

describe("normalizeGroupPriorityIds", () => {
  const group = (patch: Partial<BuffGroup>) =>
    ({
      buffIds: [1, 2],
      priorityBuffIds: [2, 5, 2],
      monitorAll: false,
      ...patch,
    }) as BuffGroup;

  it("drops priorities outside the group", () => {
    expect(normalizeGroupPriorityIds(group({}))).toEqual([2]);
  });

  it("keeps every priority when the group monitors all", () => {
    expect(normalizeGroupPriorityIds(group({ monitorAll: true }))).toEqual([
      2, 5,
    ]);
  });
});
