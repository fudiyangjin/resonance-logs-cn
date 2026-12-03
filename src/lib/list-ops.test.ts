import { describe, expect, it } from "vitest";
import { moveItem, moveWhere, unique } from "./list-ops";

describe("unique", () => {
  it("keeps the first occurrence order", () => {
    expect(unique([3, 1, 3, 2, 1])).toEqual([3, 1, 2]);
  });
});

describe("moveItem", () => {
  it("moves one step like a swap with the neighbour", () => {
    expect(moveItem([1, 2, 3], 2, 0)).toEqual([2, 1, 3]);
    expect(moveItem([1, 2, 3], 2, 2)).toEqual([1, 3, 2]);
  });

  it("moves across several places in either direction", () => {
    expect(moveItem([1, 2, 3, 4, 5], 5, 0)).toEqual([5, 1, 2, 3, 4]);
    expect(moveItem([1, 2, 3, 4, 5], 1, 3)).toEqual([2, 3, 4, 1, 5]);
    expect(moveItem([1, 2, 3, 4, 5], 2, 4)).toEqual([1, 3, 4, 5, 2]);
  });

  it("returns the same array out of range, in place or when absent", () => {
    const ids = [1, 2, 3];
    expect(moveItem(ids, 1, -1)).toBe(ids);
    expect(moveItem(ids, 3, 3)).toBe(ids);
    expect(moveItem(ids, 2, 1)).toBe(ids);
    expect(moveItem(ids, 9, 0)).toBe(ids);
  });
});

describe("moveWhere", () => {
  it("moves records by a key", () => {
    const list = [{ id: "a" }, { id: "b" }];
    expect(moveWhere(list, (item) => item.id === "b", 0)).toEqual([
      { id: "b" },
      { id: "a" },
    ]);
  });
});
