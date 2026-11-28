import { describe, expect, it } from "vitest";

import type { Rect } from "../hud-geometry";
import { centreSnapLines, rectSnapLines, snapMove } from "./hud-snap";

function rect(left: number, top: number, width = 100, height = 50): Rect {
  return { left, top, width, height };
}

const other = rect(200, 300, 120, 80);
const lines = rectSnapLines(other);

describe("snapMove", () => {
  it("does nothing when no line is within the threshold", () => {
    expect(snapMove(rect(500, 600), lines)).toEqual({
      dx: 0,
      dy: 0,
      guides: [],
    });
  });

  it("locks the left edge onto another panel's left edge", () => {
    const result = snapMove(rect(204, 600), lines);
    expect(result.dx).toBe(-4);
    expect(result.dy).toBe(0);
    expect(result.guides).toEqual([{ axis: "x", at: 200, from: 300, to: 650 }]);
  });

  it("picks the closest of the start, centre and end edges", () => {
    // Moving right edge 318 is 2px from 320; its left edge 218 is far.
    const result = snapMove(rect(218, 600), lines);
    expect(result.dx).toBe(2);
  });

  it("aligns centres", () => {
    // other centre x = 260; moving centre = 207 + 50 = 257.
    expect(snapMove(rect(207, 600), lines).dx).toBe(3);
  });

  it("snaps both axes independently", () => {
    const result = snapMove(rect(323, 383), lines);
    expect(result.dx).toBe(-3); // left 323 -> other right 320
    expect(result.dy).toBe(-3); // top 383 -> other bottom 380
    expect(result.guides).toHaveLength(2);
  });

  it("leaves a locked axis alone", () => {
    const result = snapMove(rect(204, 302), lines, {
      axes: { x: false, y: true },
    });
    expect(result.dx).toBe(0);
    expect(result.dy).toBe(-2);
  });

  it("snaps to the canvas centre lines", () => {
    const area = rect(0, 0, 1920, 1080);
    // Centre x of the moving rect: 905 + 50 = 955, canvas centre 960.
    const result = snapMove(rect(905, 100), centreSnapLines(area));
    expect(result.dx).toBe(5);
    expect(result.guides[0]).toEqual({ axis: "x", at: 960, from: 0, to: 1080 });
  });
});
