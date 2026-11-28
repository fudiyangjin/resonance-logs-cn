import { describe, expect, it } from "vitest";

import { frameOn } from "$lib/hud-layout/local-frame";
import type { LayoutRect } from "$lib/hud-layout/transform";
import { frameChange } from "./hud-game-follow";

const monitor = {
  key: "0,0",
  x: 0,
  y: 0,
  width: 1920,
  height: 1080,
  scale: 1,
};
const game = (left: number, top: number, width = 1280): LayoutRect => ({
  left,
  top,
  width,
  height: (width * 9) / 16,
});

describe("frameChange", () => {
  const stored = frameOn(monitor, game(100, 80));

  it("is the frame before and after a move", () => {
    const current = frameOn(monitor, game(340, 50));
    expect(frameChange(stored, current)).toEqual({
      from: stored,
      to: current,
    });
  });

  it("sees a resize as well", () => {
    expect(
      frameChange(stored, frameOn(monitor, game(100, 80, 1600))),
    ).not.toBeNull();
  });

  it("ignores rounding noise", () => {
    expect(frameChange(stored, frameOn(monitor, game(101, 81)))).toBeNull();
  });

  it("needs a reference on the same monitor", () => {
    const current = frameOn(monitor, game(340, 50));
    expect(frameChange(null, current)).toBeNull();
    expect(
      frameChange({ ...stored, monitorKey: "1920,0" }, current),
    ).toBeNull();
  });

  it("needs a game window on this monitor now", () => {
    expect(frameChange(stored, frameOn(monitor, game(1500, 50)))).toBeNull();
    expect(frameChange(stored, frameOn(monitor, null))).toBeNull();
  });
});

describe("frameOn", () => {
  it("is the monitor in logical px with the game window on it", () => {
    expect(
      frameOn(
        { ...monitor, width: 3840, height: 2160, scale: 1.5 },
        game(0, 0),
      ),
    ).toEqual({
      monitorKey: "0,0",
      width: 2560,
      height: 1440,
      game: game(0, 0),
      panels: [],
    });
  });

  it("drops a game window whose centre is on another monitor", () => {
    expect(frameOn(monitor, game(2000, 80)).game).toBeNull();
  });
});
