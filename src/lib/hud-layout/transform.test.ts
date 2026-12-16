import { describe, expect, it } from "vitest";

import {
  ICON_SIZE_MIN,
  SCALE_MAX,
  frameTransform,
  framesMatch,
  groupPanels,
  offsetTransform,
  scaleFrame,
  type FramePanel,
  type LayoutFrame,
} from "./transform";

/** A game filling a monitor of this size. */
const fullscreen = (width: number, height: number): LayoutFrame => ({
  width,
  height,
  game: { left: 0, top: 0, width, height },
});

/** A panel whose stored position is its box's top-left. */
const panel = (
  x: number,
  y: number,
  width: number,
  height: number,
): FramePanel => ({
  at: { x, y },
  box: { left: x, top: y, width, height },
});

describe("framesMatch", () => {
  it("compares the game windows, not only the monitors", () => {
    const screen = fullscreen(2560, 1440);
    const windowed: LayoutFrame = {
      ...screen,
      game: { left: 901, top: 108, width: 1600, height: 1200 },
    };
    expect(framesMatch(screen, windowed)).toBe(false);
    expect(framesMatch(windowed, { ...windowed })).toBe(true);
  });

  it("ignores rounding noise", () => {
    const a: LayoutFrame = {
      width: 2560,
      height: 1440,
      game: { left: 300, top: 200, width: 1600, height: 900 },
    };
    const b: LayoutFrame = {
      ...a,
      game: { left: 301, top: 199, width: 1601, height: 900 },
    };
    expect(framesMatch(a, b)).toBe(true);
    expect(frameTransform(a, b)).toBeNull();
  });
});

describe("frameTransform", () => {
  it("is a plain move when only the game window moved", () => {
    const from: LayoutFrame = {
      width: 2560,
      height: 1440,
      game: { left: 300, top: 200, width: 1600, height: 900 },
    };
    const to: LayoutFrame = {
      ...from,
      game: { left: 500, top: 150, width: 1600, height: 900 },
    };
    const t = frameTransform(from, to)!;
    for (const point of [
      { x: 320, y: 220 },
      { x: 1100, y: 650 },
      { x: 1850, y: 1050 },
    ]) {
      expect(t.point(point)).toEqual({ x: point.x + 200, y: point.y - 50 });
    }
    expect(t.scale(1.25)).toBe(1.25);
    expect(t.icon(44)).toBe(44);
  });

  it("keeps panels at the same place relative to the game UI on a smaller screen", () => {
    const t = frameTransform(fullscreen(2560, 1440), fullscreen(1920, 1080))!;
    // Bottom centre (above the skill bar): stays bottom centre.
    expect(t.point({ x: 1180, y: 1240 })).toEqual({ x: 885, y: 930 });
    // Right edge (roster): keeps its distance from the right edge, scaled.
    expect(t.point({ x: 2200, y: 40 })).toEqual({ x: 1650, y: 30 });
    // Left edge.
    expect(t.point({ x: 240, y: 600 })).toEqual({ x: 180, y: 450 });
    expect(t.scale(1)).toBe(0.75);
    expect(t.icon(48)).toBe(36);
  });

  it("scales like the game UI, which keeps the 16:9 design on screen", () => {
    // 16:10 is as wide as 16:9: the game UI keeps its size.
    const taller = frameTransform(
      fullscreen(1920, 1080),
      fullscreen(1920, 1200),
    )!;
    expect(taller.scale(1)).toBe(1);
    expect(taller.icon(48)).toBe(48);
    // Top-right corner (team panel): same distance from both edges.
    expect(taller.point({ x: 1692, y: 262 })).toEqual({ x: 1692, y: 262 });
    // 5:4 at 1280 wide: the UI shrinks to 1280/1920.
    const square = frameTransform(
      fullscreen(1920, 1080),
      fullscreen(1280, 1024),
    )!;
    expect(square.scale(1.5)).toBe(1);
    expect(square.point({ x: 1692, y: 262 })).toEqual({ x: 1128, y: 175 });
  });

  it("follows the edges and the centre of a wider game window separately", () => {
    const t = frameTransform(fullscreen(1920, 1080), fullscreen(2560, 1080))!;
    expect(t.point({ x: 100, y: 500 }).x).toBe(100);
    expect(t.point({ x: 960, y: 500 }).x).toBe(1280);
    expect(t.point({ x: 1800, y: 500 }).x).toBe(2440);
    expect(t.scale(1)).toBe(1);
  });

  it("maps a fullscreen layout into a windowed game", () => {
    const t = frameTransform(fullscreen(1920, 1080), {
      width: 2560,
      height: 1440,
      game: { left: 480, top: 270, width: 1600, height: 900 },
    })!;
    expect(t.point({ x: 0, y: 0 })).toEqual({ x: 480, y: 270 });
    expect(t.point({ x: 1920, y: 1080 })).toEqual({ x: 2080, y: 1170 });
  });

  it("keeps panels beside a windowed game on screen by their measured size", () => {
    const from: LayoutFrame = {
      width: 2560,
      height: 1440,
      game: { left: 0, top: 0, width: 1920, height: 1080 },
      panels: [
        panel(2180, 100, 340, 200),
        // Below the game window.
        panel(100, 1200, 300, 240),
      ],
    };
    const t = frameTransform(from, fullscreen(1920, 1080))!;
    expect(t.point({ x: 2180, y: 100 })).toEqual({ x: 1920 - 340, y: 100 });
    expect(t.point({ x: 100, y: 1200 })).toEqual({ x: 100, y: 1080 - 240 });
  });

  it("lets a panel hanging off the screen keep hanging off", () => {
    const from: LayoutFrame = {
      width: 1920,
      height: 1080,
      game: { left: 400, top: 100, width: 1280, height: 720 },
      // 220 px of it show, the rest is past the right edge.
      panels: [panel(1700, 300, 600, 50)],
    };
    const moved = (dx: number) =>
      frameTransform(from, {
        ...from,
        game: { ...from.game, left: from.game.left + dx },
      })!;
    // It follows the game window, instead of being pulled back whole.
    expect(moved(-100).point({ x: 1700, y: 300 })).toEqual({ x: 1600, y: 300 });
    // But no more of it goes off the screen than before.
    expect(moved(100).point({ x: 1700, y: 300 })).toEqual({ x: 1700, y: 300 });
  });

  it("keeps a point no measured panel stands on on the screen", () => {
    const from: LayoutFrame = {
      width: 2560,
      height: 1080,
      game: { left: 0, top: 0, width: 1000, height: 1080 },
    };
    const t = frameTransform(from, fullscreen(1280, 1080))!;
    // The narrow window's UI is 1000/1920 the design size, the new one
    // 1280/1920: distances from the centre grow by 1.28.
    expect(t.point({ x: 1100, y: 500 })).toEqual({ x: 1280, y: 489 });
  });

  it("keeps panels before a windowed game on screen", () => {
    const from: LayoutFrame = {
      width: 2560,
      height: 1440,
      game: { left: 640, top: 360, width: 1280, height: 720 },
    };
    const t = frameTransform(from, fullscreen(1920, 1080))!;
    expect(t.point({ x: 200, y: 100 })).toEqual({ x: 0, y: 0 });
  });

  it("clamps sizes to what the editor allows", () => {
    const t = frameTransform(fullscreen(1280, 720), fullscreen(3840, 2160))!;
    expect(t.scale(1.5)).toBe(SCALE_MAX);
    const down = frameTransform(fullscreen(3840, 2160), fullscreen(1280, 720))!;
    expect(down.icon(40)).toBe(ICON_SIZE_MIN);
  });
});

describe("panel groups", () => {
  it("joins panels whose edit frames touch, transitively", () => {
    const groups = groupPanels([
      panel(0, 0, 100, 50),
      // 20 px right of the first: the two frames touch.
      panel(120, 0, 100, 50),
      // 20 px below the second.
      panel(120, 70, 100, 50),
      // 21 px right of the second.
      panel(241, 0, 100, 50),
    ]);
    expect(groups.map((group) => group.members)).toEqual([
      [
        { x: 0, y: 0 },
        { x: 120, y: 0 },
        { x: 120, y: 70 },
      ],
      [{ x: 241, y: 0 }],
    ]);
    expect(groups[0]!.box).toEqual({
      left: 0,
      top: 0,
      width: 220,
      height: 120,
    });
  });

  it("keeps touching frames together after mixed-DPI subpixel rounding", () => {
    // 2560 physical pixels to the left of a 150% display give its canvas
    // a fractional origin. The browser can round one box down by 1/64 px.
    const a = panel(120, 314, 220, 36);
    const b = panel(360, 314, 220, 36);
    a.at.y = 350;
    b.at.y = 350;
    const from = { ...fullscreen(1280, 720), panels: [a, b] };
    const to = fullscreen(2560, 1080);
    const single = frameTransform(from, to)!;
    a.box.left -= 1 / 64;
    const spanning = frameTransform(from, to)!;
    expect(groupPanels(from.panels)).toHaveLength(1);
    expect(spanning.point(b.at)).toEqual(single.point(b.at));
    expect(spanning.point(b.at).x).toBe(540);
    expect(groupPanels([a, panel(360.1, 314, 220, 36)])).toHaveLength(2);
  });

  it("moves a tight group across an anchor boundary as one piece", () => {
    const from: LayoutFrame = {
      ...fullscreen(3440, 1440),
      panels: [panel(1100, 1000, 100, 60), panel(1201, 1000, 100, 60)],
    };
    const to = fullscreen(2560, 1440);
    // On their own the two sit on either side of the first third's edge
    // and part ways.
    const apart = frameTransform(fullscreen(3440, 1440), to)!;
    expect(apart.point({ x: 1100, y: 1000 }).x).toBe(1100);
    expect(apart.point({ x: 1201, y: 1000 }).x).toBe(761);
    // Together they follow the centre and keep their spacing.
    const t = frameTransform(from, to)!;
    expect(t.point({ x: 1100, y: 1000 })).toEqual({ x: 660, y: 1000 });
    expect(t.point({ x: 1201, y: 1000 })).toEqual({ x: 761, y: 1000 });
  });

  it("scales a group's spacing with its panels", () => {
    const from: LayoutFrame = {
      ...fullscreen(2560, 1440),
      panels: [panel(1000, 1200, 100, 40), panel(1100, 1240, 100, 40)],
    };
    const t = frameTransform(from, fullscreen(1920, 1080))!;
    expect(t.point({ x: 1000, y: 1200 })).toEqual({ x: 750, y: 900 });
    expect(t.point({ x: 1100, y: 1240 })).toEqual({ x: 825, y: 930 });
  });

  it("changes nothing when the aspect ratio stays", () => {
    const panels = [
      panel(40, 40, 300, 200),
      panel(1100, 1200, 360, 120),
      panel(2200, 600, 300, 400),
    ];
    const to = fullscreen(1920, 1080);
    const grouped = frameTransform({ ...fullscreen(2560, 1440), panels }, to)!;
    const alone = frameTransform(fullscreen(2560, 1440), to)!;
    for (const { at } of panels) {
      expect(grouped.point(at)).toEqual(alone.point(at));
    }
  });
});

describe("offsetTransform", () => {
  it("only moves points", () => {
    const t = offsetTransform({ x: 5, y: -3 });
    expect(t.point({ x: 1, y: 1 })).toEqual({ x: 6, y: -2 });
    expect(t.scale(1.3)).toBe(1.3);
    expect(t.icon(50)).toBe(50);
  });
});

describe("scaleFrame", () => {
  it("scales the monitor and the game window, not the panels", () => {
    const panels = [panel(100, 200, 300, 40)];
    const frame = {
      monitorKey: "0,0",
      width: 1650,
      height: 1100,
      game: { left: 110, top: 55, width: 1320, height: 990 },
      panels,
    };
    const scaled = scaleFrame(frame, 1 / 1.1);
    const values = [
      scaled.width,
      scaled.height,
      scaled.game.left,
      scaled.game.top,
      scaled.game.width,
      scaled.game.height,
    ];
    [1500, 1000, 100, 50, 1200, 900].forEach((expected, index) =>
      expect(values[index]).toBeCloseTo(expected, 9),
    );
    expect(scaled.monitorKey).toBe("0,0");
    expect(scaled.panels).toBe(panels);
  });
});
