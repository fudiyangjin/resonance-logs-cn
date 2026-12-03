import { describe, expect, it } from "vitest";
import { dropIndex, edgeScrollSpeed, rowOffset } from "./reorder-geometry";

// Three 40px rows with an 8px gap: tops 0 / 48 / 96, middles 20 / 68 / 116.
const mids = [20, 68, 116];

describe("dropIndex", () => {
  it("stays in place until the leading edge passes a neighbour's middle", () => {
    expect(dropIndex(mids, 0, 0, 40)).toBe(0);
    expect(dropIndex(mids, 0, 27, 67)).toBe(0);
    expect(dropIndex(mids, 1, 48, 88)).toBe(1);
    expect(dropIndex(mids, 2, 69, 109)).toBe(2);
  });

  it("lands past every middle its leading edge crossed", () => {
    expect(dropIndex(mids, 0, 29, 69)).toBe(1);
    expect(dropIndex(mids, 2, 67, 107)).toBe(1);
    expect(dropIndex(mids, 2, 19, 59)).toBe(0);
  });

  it("reaches the last place when stopped at the list's bottom", () => {
    // Rows of equal height: the dragged middle only meets the last middle.
    expect(dropIndex(mids, 0, 96, 136)).toBe(2);
    expect(dropIndex(mids, 1, 96, 136)).toBe(2);
  });

  it("reaches the first place with a row taller than the first", () => {
    // 40 / 120 / 40px rows: middles 20 / 108 / 196; the tall row at the top.
    expect(dropIndex([20, 108, 196], 1, 0, 120)).toBe(0);
  });
});

describe("rowOffset", () => {
  it("shifts the rows between the two places towards the left place", () => {
    expect([0, 1, 2, 3].map((index) => rowOffset(index, 0, 2, 48))).toEqual([
      0, -48, -48, 0,
    ]);
    expect([0, 1, 2, 3].map((index) => rowOffset(index, 3, 1, 48))).toEqual([
      0, 48, 48, 0,
    ]);
  });

  it("moves nothing while the row is over its own place", () => {
    expect([0, 1, 2].map((index) => rowOffset(index, 1, 1, 48))).toEqual([
      0, 0, 0,
    ]);
  });
});

describe("edgeScrollSpeed", () => {
  it("is zero away from the edges", () => {
    expect(edgeScrollSpeed(300, 0, 600)).toBe(0);
    expect(edgeScrollSpeed(40, 0, 600)).toBe(0);
  });

  it("grows towards each edge and stops at the maximum", () => {
    expect(edgeScrollSpeed(39, 0, 600)).toBe(-1);
    expect(edgeScrollSpeed(0, 0, 600)).toBe(-16);
    expect(edgeScrollSpeed(-50, 0, 600)).toBe(-16);
    expect(edgeScrollSpeed(580, 0, 600)).toBe(8);
    expect(edgeScrollSpeed(700, 0, 600)).toBe(16);
  });

  it("splits a short container between the two zones", () => {
    expect(edgeScrollSpeed(30, 0, 60)).toBe(0);
    expect(edgeScrollSpeed(0, 0, 60)).toBe(-16);
  });
});
