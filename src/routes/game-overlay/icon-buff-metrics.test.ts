import { describe, expect, it } from "vitest";
import {
  iconBuffCellHeight,
  iconBuffCellWidth,
  iconBuffTimeFontSize,
} from "./icon-buff-metrics";

describe("icon buff metrics", () => {
  it("never shrinks the time below 10 px", () => {
    expect(iconBuffTimeFontSize(24)).toBe(10);
    expect(iconBuffTimeFontSize(45)).toBe(12);
    expect(iconBuffTimeFontSize(120)).toBe(31);
  });

  it("widens the cell by 8 px around the icon", () => {
    expect(iconBuffCellWidth(45)).toBe(53);
  });

  it("stacks name, icon and time with 2 px gaps", () => {
    const all = { showName: true, showTime: true };
    expect(iconBuffCellHeight(45, all)).toBe(10 + 2 + 45 + 2 + 12);
    expect(iconBuffCellHeight(24, all)).toBe(10 + 2 + 24 + 2 + 10);
    expect(iconBuffCellHeight(120, all)).toBe(10 + 2 + 120 + 2 + 31);
  });

  it("leaves out the rows that are hidden", () => {
    expect(iconBuffCellHeight(45, { showName: false, showTime: true })).toBe(
      45 + 2 + 12,
    );
    expect(iconBuffCellHeight(45, { showName: true, showTime: false })).toBe(
      10 + 2 + 45,
    );
    expect(iconBuffCellHeight(45, { showName: false, showTime: false })).toBe(
      45,
    );
  });
});
