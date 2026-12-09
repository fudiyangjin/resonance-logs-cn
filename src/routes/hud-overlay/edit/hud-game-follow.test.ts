import { describe, expect, it } from "vitest";

import { frameOn } from "$lib/hud-layout/local-frame";
import type {
  FramePanel,
  LayoutRect,
  StoredLayoutFrame,
} from "$lib/hud-layout/transform";
import { frameChange, nextLayoutFrame } from "./hud-game-follow";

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
const panelAt = (x: number, y: number): FramePanel => ({
  at: { x, y },
  box: { left: x, top: y, width: 200, height: 80 },
});
/** The frame of a game window that is on the monitor. */
const on = (rect: LayoutRect, panels: FramePanel[] = []): StoredLayoutFrame =>
  frameOn(monitor, rect, panels)!;

describe("frameChange", () => {
  const stored = on(game(100, 80));

  it("is the frame before and after a move", () => {
    const current = on(game(340, 50));
    expect(frameChange(stored, current)).toEqual({
      from: stored,
      to: current,
    });
  });

  it("sees a resize as well", () => {
    expect(frameChange(stored, on(game(100, 80, 1600)))).not.toBeNull();
  });

  it("ignores rounding noise", () => {
    expect(frameChange(stored, on(game(101, 81)))).toBeNull();
  });

  it("needs a reference on the same monitor", () => {
    const current = on(game(340, 50));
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
  it("is the monitor in page px with the game window on it", () => {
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
      unit: "page",
    });
  });

  it("is no frame without a game window on this monitor", () => {
    expect(frameOn(monitor, null)).toBeNull();
    expect(frameOn(monitor, game(2000, 80))).toBeNull();
  });
});

describe("nextLayoutFrame", () => {
  const gameWindow = game(100, 80);
  const before = [panelAt(40, 40)];
  const after = [panelAt(600, 300)];

  it("keeps the recorded window through an edit with the game closed", () => {
    // Edited in game: the window is recorded.
    const first = nextLayoutFrame(null, on(gameWindow, before), before, true);
    expect(first).toEqual(on(gameWindow, before));

    // Edited with the game closed: the window stays, the boxes follow.
    const second = nextLayoutFrame(first, frameOn(monitor, null), after, true);
    expect(second).toEqual({ ...first, panels: after });

    // In game again with the same window: nothing to follow.
    expect(frameChange(second, on(gameWindow))).toBeNull();
  });

  it("records nothing before a game window was ever found", () => {
    expect(nextLayoutFrame(null, frameOn(monitor, null), after, true)).toBe(
      null,
    );
    // The first edit in game asks nothing and takes the window as it is.
    expect(frameChange(null, on(gameWindow))).toBeNull();
    expect(nextLayoutFrame(null, on(gameWindow, after), after, true)).toEqual(
      on(gameWindow, after),
    );
  });

  it("still asks after the game window really changed", () => {
    const stored = nextLayoutFrame(null, on(gameWindow, before), before, true);
    const moved = on(game(300, 60, 1600), before);
    expect(frameChange(stored, moved)).toEqual({ from: stored, to: moved });
  });

  it("keeps the reference while a prompt is unanswered", () => {
    const stored = on(gameWindow, before);
    const next = nextLayoutFrame(
      stored,
      on(game(300, 60), after),
      after,
      false,
    );
    expect(next).toEqual({ ...stored, panels: after });
  });

  it("takes the window found now once the prompt is answered", () => {
    const stored = on(gameWindow, before);
    const current = on(game(300, 60), after);
    expect(nextLayoutFrame(stored, current, after, true)).toBe(current);
  });
});
