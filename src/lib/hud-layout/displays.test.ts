import { describe, expect, it } from "vitest";
import type { Monitor } from "@tauri-apps/api/window";
import {
  canvasRect,
  displayLayout,
  extendedDisplays,
  gameDisplay,
  onScreen,
  screenAt,
  toCanvas,
} from "./displays";

function monitor(
  name: string,
  x: number,
  y: number,
  scaleFactor: number,
): Monitor {
  return {
    name,
    position: { x, y },
    size: { width: 1920, height: 1080 },
    scaleFactor,
  } as Monitor;
}

const main = monitor("main", 0, 0, 1.25);
const above = monitor("top", 500, -1080, 1);
const left = monitor("left", -1920, 0, 1.5);

describe("extended desktop geometry", () => {
  it("deduplicates clones, supports vertical offsets and excludes gaps", () => {
    const monitors = extendedDisplays([
      main,
      above,
      left,
      { ...main, name: "clone" },
    ]);
    expect(monitors).toEqual([main, above, left]);
    const layout = displayLayout(monitors, main, 1.25, 1.25);
    expect(layout.bounds).toEqual({
      left: -1920,
      top: -1080,
      width: 4340,
      height: 2160,
    });
    expect(screenAt(layout, { x: 0, y: 0 })).toBeUndefined();
    expect(screenAt(layout, { x: 2000, y: 0 })?.id).toBe("top");
    expect(screenAt(layout, { x: 1536, y: 864 })?.id).toBe("main");
    expect(screenAt(layout, { x: 1535, y: 864 })?.id).toBe("left");
    expect(
      gameDisplay(monitors, { x: -500, y: 60, width: 1600, height: 900 }),
    ).toBe(main);
    expect(gameDisplay(monitors, null)).toBeUndefined();
  });

  it.each([1, 1.25, 1.5])(
    "keeps physical size when the window DPI changes to %s",
    (scale) => {
      const dpr = scale * 1.2;
      const layout = displayLayout([main, left], main, dpr, scale);
      expect(layout.scale).toBeCloseTo(1.5);
      expect(layout.zoom * dpr).toBeCloseTo(1.5);
      const p = toCanvas(layout.baseScreen, { x: 200, y: 90 });
      expect(onScreen(layout.baseScreen, p)).toEqual({ x: 200, y: 90 });
      expect(p.x * layout.zoom * dpr).toBeCloseTo(2220);
      const box = canvasRect(
        {
          left: p.x * layout.zoom,
          top: 0,
          width: 20 * layout.zoom,
          height: 30 * layout.zoom,
        },
        layout.zoom,
      );
      expect(box.left).toBeCloseTo(p.x);
      expect(box.width).toBeCloseTo(20);
    },
  );
});
