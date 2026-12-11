import { describe, expect, it } from "vitest";
import { createDefaultTeammateCdSlotLayout } from "$lib/settings-store";
import type { LayoutRect } from "$lib/hud-layout/transform";
import {
  relativeCardRect,
  slotIconRow,
  slotColumn,
  specLabelCentre,
  teamCardRect,
  teamPanelAnchor,
  teamPanelNudge,
} from "./team-panel-geometry";

const screen = (width: number, height: number): LayoutRect => ({
  left: 0,
  top: 0,
  width,
  height,
});

describe("teamCardRect", () => {
  // The derivation's worked examples (分析/队伍HUD/2026-11-28 §2).
  it.each([
    [1280, 720, [1128, 174.7], [992, 178], [130, 21.3]],
    [1920, 1080, [1692, 262], [1488, 267], [195, 32]],
    [2560, 1440, [2256, 349.3], [1984, 356], [260, 42.7]],
    [2560, 1080, [2332, 262], [2128, 267], [195, 32]],
    [1280, 1024, [1128, 174.7], [992, 178], [130, 21.3]],
  ])(
    "places the first cards of a %i×%i game window",
    (width, height, five, twenty, size) => {
      const game = screen(width, height);
      const first = teamCardRect(game, "five", 1, 1)!;
      expect(first.left).toBeCloseTo(five[0]!, 0);
      expect(first.top).toBeCloseTo(five[1]!, 0);
      expect(first.width).toBeCloseTo(size[0]!, 0);
      expect(first.height).toBeCloseTo(size[1]!, 0);
      const raid = teamCardRect(game, "twenty", 1, 1)!;
      expect(raid.left).toBeCloseTo(twenty[0]!, 0);
      expect(raid.top).toBeCloseTo(twenty[1]!, 0);
    },
  );

  it("follows a windowed game's client area", () => {
    const game = { left: 300, top: 200, width: 1600, height: 900 };
    const card = teamCardRect(game, "five", 1, 5)!;
    const s = 900 / 1080;
    expect(card.left).toBeCloseTo(300 + 1600 - 228 * s);
    expect(card.top).toBeCloseTo(200 + 438 * s);
  });

  it("lays the twenty-member panel out in two columns and two halves", () => {
    const game = screen(1920, 1080);
    const card = (group: number, row: number) =>
      teamCardRect(game, "twenty", group, row)!;
    expect(card(2, 1).left - card(1, 1).left).toBeCloseTo(205.07);
    expect(card(1, 2).top - card(1, 1).top).toBeCloseTo(42);
    expect(card(3, 1).top - card(1, 1).top).toBeCloseTo(219);
    expect(card(4, 5).top).toBeCloseTo(654.3);
  });

  it("has no card past the panel", () => {
    const game = screen(1920, 1080);
    expect(teamCardRect(game, "five", 1, 6)).toBeNull();
    expect(teamCardRect(game, "twenty", 5, 1)).toBeNull();
  });
});

describe("team panel anchor", () => {
  it("is the first card moved by the offset, which scales with the game UI", () => {
    const small = screen(1920, 1080);
    const large = screen(2560, 1440);
    const nudge = { x: -10, y: 5 };
    const at = teamPanelAnchor(small, "five", nudge);
    expect(at).toEqual({ x: 1682, y: 267 });
    const big = teamPanelAnchor(large, "five", nudge);
    expect(big.x).toBeCloseTo(2256 - 13.33, 1);
    expect(big.y).toBeCloseTo(349.33 + 6.67, 1);
  });

  it("turns a dragged position back into the offset", () => {
    const game = { left: 100, top: 50, width: 1600, height: 900 };
    const nudge = { x: 12.5, y: -4 };
    const back = teamPanelNudge(
      game,
      "twenty",
      teamPanelAnchor(game, "twenty", nudge),
    );
    expect(back.x).toBeCloseTo(nudge.x);
    expect(back.y).toBeCloseTo(nudge.y);
  });

  it("takes a whole-pixel position within half a pixel of the card as no offset", () => {
    // 2560×1440: the first card's corner is at (2256, 349.33).
    const game = screen(2560, 1440);
    const first = teamCardRect(game, "five", 1, 1)!;
    const rounded = { x: Math.round(first.left), y: Math.round(first.top) };
    expect(teamPanelNudge(game, "five", rounded)).toEqual({ x: 0, y: 0 });
    const moved = teamPanelNudge(game, "five", {
      x: rounded.x + 1,
      y: rounded.y,
    });
    expect(moved.x).toBeCloseTo(1 / (1440 / 1080));
    expect(moved.y).toBe(0);
  });

  it("places cards relative to the first one", () => {
    const card = relativeCardRect(screen(1920, 1080), "twenty", 2, 1)!;
    expect(card.left).toBeCloseTo(205.07);
    expect(card.top).toBe(0);
  });
});

describe("icons and spec on a card", () => {
  const card = { left: 1000, top: 300, width: 195, height: 32 };

  it.each([1, 2 / 3, 4 / 3])(
    "places the first icon at either visible edge at scale %f",
    (scale) => {
      const game = screen(1920 * scale, 1080 * scale);
      const layout = createDefaultTeammateCdSlotLayout();
      layout.iconGap = 0;
      layout.iconSize = 43;
      layout.twenty.leftFirstIconGap = 68;
      const size = Math.round(layout.iconSize * scale);
      for (const group of [1, 2, 3, 4]) {
        const card = teamCardRect(game, "twenty", group, 1)!;
        const row = slotIconRow(
          card,
          slotColumn("twenty", group, layout),
          size,
          scale,
        );
        const offset = group % 2 === 1 ? -68 : 38.468 + 122;
        expect(row.x - card.left).toBeCloseTo(offset * scale);
        expect(row.top + size / 2).toBeCloseTo(card.top + card.height / 2);
      }
      const five = teamCardRect(game, "five", 1, 1)!;
      expect(
        slotIconRow(five, slotColumn("five", 1, layout), size, scale).x,
      ).toBe(five.left);
    },
  );

  it("uses the column's own distance when its direction is reversed", () => {
    const layout = createDefaultTeammateCdSlotLayout();
    Object.assign(layout.twenty, {
      leftSide: "right",
      rightSide: "left",
      leftFirstIconGap: 11,
      rightFirstIconGap: 7,
    });
    const left = () =>
      slotIconRow(card, slotColumn("twenty", 3, layout), 28, 1);
    const right = () =>
      slotIconRow(card, slotColumn("twenty", 4, layout), 28, 1);
    expect(left().x).toBeCloseTo(1171.468);
    expect(right()).toEqual({ x: 993, top: 302, side: "left" });
    const unchanged = right();
    layout.twenty.leftFirstIconGap = 0;
    layout.iconGap = 24;
    expect(left().x).toBeCloseTo(1160.468);
    expect(right()).toEqual(unchanged);
    layout.five.side = "right";
    layout.five.firstIconGap = 13;
    expect(
      slotIconRow(card, slotColumn("five", 1, layout), 28, 1).x,
    ).toBeCloseTo(1173.468);
  });

  it("centres the spec on the level number below the class icon", () => {
    expect(specLabelCentre(card, 2)).toEqual({ x: 1032, y: 362 });
  });
});
