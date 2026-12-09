import { describe, expect, it } from "vitest";

import {
  exceedsBounds,
  fitBounds,
  isMostlyOutside,
  panelGrip,
  resizeRatio,
  shiftIntoArea,
  unionRects,
  type Rect,
} from "./hud-geometry";

const area: Rect = { left: 0, top: 0, width: 1920, height: 1080 };

function rect(left: number, top: number, width = 100, height = 50): Rect {
  return { left, top, width, height };
}

describe("unionRects", () => {
  it("returns null for no rects", () => {
    expect(unionRects([])).toBeNull();
  });

  it("covers every rect", () => {
    expect(unionRects([rect(10, 20), rect(300, -5, 20, 20)])).toEqual({
      left: 10,
      top: -5,
      width: 310,
      height: 75,
    });
  });
});

describe("shiftIntoArea", () => {
  it("leaves a rect that is already inside", () => {
    expect(shiftIntoArea(rect(10, 10), area)).toEqual({ x: 0, y: 0 });
  });

  it("pulls a rect back over the right and bottom edges", () => {
    expect(shiftIntoArea(rect(1900, 1070), area)).toEqual({ x: -80, y: -40 });
  });

  it("pulls a rect back over the left and top edges", () => {
    expect(shiftIntoArea(rect(-30, -8), area)).toEqual({ x: 30, y: 8 });
  });

  it("keeps the top-left corner inside when the rect is larger", () => {
    expect(shiftIntoArea(rect(50, -10, 3000, 50), area)).toEqual({
      x: -50,
      y: 10,
    });
  });
});

describe("panelGrip", () => {
  it("lets a long panel hang off the right and bottom edges", () => {
    const long = rect(1800, 1000, 1200, 600);
    expect(shiftIntoArea(panelGrip(long), area)).toEqual({ x: 0, y: 0 });
    expect(isMostlyOutside(long, area)).toBe(false);
  });

  it("keeps the corner on the monitor", () => {
    expect(shiftIntoArea(panelGrip(rect(1900, 1070, 1200, 600)), area)).toEqual(
      { x: -28, y: -38 },
    );
    expect(shiftIntoArea(panelGrip(rect(-30, -8, 1200, 600)), area)).toEqual({
      x: 30,
      y: 8,
    });
  });

  it("is the whole box of a panel smaller than the grip", () => {
    expect(panelGrip(rect(10, 10, 20, 30))).toEqual(rect(10, 10, 20, 30));
  });
});

describe("isMostlyOutside", () => {
  it("is false for a visible rect", () => {
    expect(isMostlyOutside(rect(1800, 10), area)).toBe(false);
  });

  it("is true when only a sliver shows", () => {
    expect(isMostlyOutside(rect(1910, 10), area)).toBe(true);
  });

  it("is true when fully outside", () => {
    expect(isMostlyOutside(rect(2500, 10), area)).toBe(true);
  });
});

describe("resizeRatio", () => {
  it("keeps the corner under the pointer along the diagonal", () => {
    // Dragging the corner by the full diagonal doubles the panel.
    expect(resizeRatio(rect(0, 0, 100, 50), 100, 50)).toBeCloseTo(2);
  });

  it("weights the drag by the panel shape", () => {
    // A wide panel barely grows when dragged straight down.
    expect(resizeRatio(rect(0, 0, 400, 20), 0, 20)).toBeLessThan(1.01);
  });

  it("never reaches zero", () => {
    expect(resizeRatio(rect(0, 0, 100, 50), -500, -500)).toBeGreaterThan(0);
  });
});

describe("fitBounds", () => {
  it("adds the margin and rounds outward", () => {
    expect(fitBounds(rect(100.4, 200.6, 50, 50), 32, area)).toEqual({
      left: 68,
      top: 168,
      width: 115,
      height: 115,
    });
  });

  it("stays inside the area", () => {
    expect(fitBounds(rect(5, 1050, 100, 50), 32, area)).toEqual({
      left: 0,
      top: 1018,
      width: 137,
      height: 62,
    });
  });

  it("covers only the part of the content on the area", () => {
    // Content hanging off the right edge of a smaller monitor.
    expect(fitBounds(rect(1800, 100, 400, 50), 32, area)).toEqual({
      left: 1768,
      top: 68,
      width: 152,
      height: 114,
    });
  });

  it("is null when the content is entirely off the area", () => {
    // Panels placed on a wider monitor, the HUD moved to this one.
    expect(fitBounds(rect(2400, 100), 32, area)).toBeNull();
  });
});

describe("exceedsBounds", () => {
  it("detects growth on any side", () => {
    const bounds = rect(100, 100, 300, 300);
    expect(exceedsBounds(rect(150, 150), bounds)).toBe(false);
    expect(exceedsBounds(rect(150, 90), bounds)).toBe(true);
    expect(exceedsBounds(rect(350, 150), bounds)).toBe(true);
  });
});
