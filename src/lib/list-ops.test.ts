import { describe, expect, it } from "vitest";
import { moveItem, moveWhere, unique } from "./list-ops";

describe("unique", () => {
  it("keeps the first occurrence order", () => {
    expect(unique([3, 1, 3, 2, 1])).toEqual([3, 1, 2]);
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

describe("moveWhere", () => {
  it("moves records by a key", () => {
    const list = [{ id: "a" }, { id: "b" }];
    expect(moveWhere(list, (item) => item.id === "b", "up")).toEqual([
      { id: "b" },
      { id: "a" },
    ]);
  });
});
