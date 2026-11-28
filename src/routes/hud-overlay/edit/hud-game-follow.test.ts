import { describe, expect, it } from "vitest";

import type { Rect } from "../hud-geometry";
import { gameWindowReference, gameWindowShift } from "./hud-game-follow";

const canvas: Rect = { left: 0, top: 0, width: 1920, height: 1080 };
const game = (left: number, top: number): Rect => ({
  left,
  top,
  width: 1280,
  height: 720,
});

describe("gameWindowShift", () => {
  const reference = { monitorKey: "0,0", left: 100, top: 80 };

  it("is the move of the top-left corner", () => {
    expect(gameWindowShift(reference, "0,0", game(340, 50), canvas)).toEqual({
      x: 240,
      y: -30,
    });
  });

  it("ignores rounding noise", () => {
    expect(gameWindowShift(reference, "0,0", game(101, 81), canvas)).toBeNull();
  });

  it("needs a reference on the same monitor", () => {
    expect(gameWindowShift(null, "0,0", game(340, 50), canvas)).toBeNull();
    expect(
      gameWindowShift(reference, "1920,0", game(340, 50), canvas),
    ).toBeNull();
  });

  it("ignores a game window that is now on another monitor", () => {
    expect(
      gameWindowShift(reference, "0,0", game(1500, 50), canvas),
    ).toBeNull();
  });
});

describe("gameWindowReference", () => {
  it("keeps the top-left corner of a game window on this monitor", () => {
    expect(gameWindowReference("0,0", game(100, 80), canvas)).toEqual({
      monitorKey: "0,0",
      left: 100,
      top: 80,
    });
  });

  it("keeps nothing for a game window on another monitor", () => {
    expect(gameWindowReference("0,0", game(2000, 80), canvas)).toBeNull();
  });
});
