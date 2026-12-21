import { describe, expect, it } from "vitest";
import { DEFAULT_OVERLAY_POSITIONS } from "../../routes/game-overlay/overlay-constants";
import { DEFAULT_MONSTER_OVERLAY_POSITIONS } from "../../routes/monster-overlay/monster-constants";
import { frameTransform } from "./transform";
import {
  transformOverlayPositions,
  transformOverlaySizes,
  transformMonsterPositions,
  transformMonsterSizes,
  transformDamageLayout,
  transformBuffGroup,
  transformSkillCdRegion,
  transformResourceSections,
} from "./walk";

const screen = { width: 2560, height: 1440 };
const game = { width: 1920, height: 1080 };
const offset = frameTransform(
  { ...screen, game: { ...game, left: 0, top: 0 } },
  { ...screen, game: { ...game, left: 300, top: 120 } },
)!;
describe("portable layout fields", () => {
  it("fills default positions, including missing per-icon placements", () => {
    const defaults = transformOverlayPositions(undefined, offset);
    expect(defaults.textBuffPanel).toEqual(
      offset.point(DEFAULT_OVERLAY_POSITIONS.textBuffPanel),
    );
    const positions = transformOverlayPositions(
      {
        iconBuffPositions: { 101: { x: 1, y: 2 } },
        categoryIconPositions: { food: { x: 3, y: 4 } },
      },
      offset,
    );
    expect(positions.iconBuffPositions[101]).toEqual({ x: 301, y: 122 });
    expect(positions.categoryIconPositions?.food).toEqual({ x: 303, y: 124 });
  });
  it("moves only resource sections with a stored position", () => {
    expect(
      transformResourceSections(
        {
          bar: { position: { x: 1, y: 1 }, visible: true },
          dots: { visible: false },
        },
        offset,
      ),
    ).toEqual({
      bar: { position: { x: 301, y: 121 }, visible: true },
      dots: { visible: false },
    });
  });
  it("moves damage groups without changing their scale", () => {
    expect(transformDamageLayout({ x: 1, y: 2, scale: 1.5 }, offset)).toEqual({
      x: 301,
      y: 122,
      scale: 1.5,
    });
  });
});
describe("transformMonsterPositions", () => {
  it("fills in defaults and moves every panel", () => {
    const next = transformMonsterPositions({ hpPanel: { x: 0, y: 0 } }, offset);
    expect(next.hpPanel).toEqual({ x: 300, y: 120 });
    expect(next.rosterPanel).toEqual({
      x: DEFAULT_MONSTER_OVERLAY_POSITIONS.rosterPanel.x + 300,
      y: DEFAULT_MONSTER_OVERLAY_POSITIONS.rosterPanel.y + 120,
    });
    expect(Object.keys(next).sort()).toEqual(
      Object.keys(DEFAULT_MONSTER_OVERLAY_POSITIONS).sort(),
    );
  });
});

describe("resizing transforms", () => {
  const smaller = frameTransform(
    {
      width: 2560,
      height: 1440,
      game: { left: 0, top: 0, width: 2560, height: 1440 },
    },
    {
      width: 1920,
      height: 1080,
      game: { left: 0, top: 0, width: 1920, height: 1080 },
    },
  )!;

  it("scales the size of placed icons, groups and panels", () => {
    const sizes = transformOverlaySizes(
      { textBuffPanelScale: 1, iconBuffSizes: {} as Record<number, number> },
      { iconBuffPositions: { 101: { x: 1, y: 2 } } },
      smaller,
    );
    expect(sizes.textBuffPanelScale).toBe(0.75);
    expect(sizes.iconBuffSizes[101]).toBe(33);
    expect(
      transformBuffGroup(
        { position: { x: 40, y: 40 }, iconSize: 44 },
        { x: 0, y: 0 },
        smaller,
      ),
    ).toEqual({ position: { x: 30, y: 30 }, iconSize: 33 });
    expect(
      transformSkillCdRegion({ position: { x: 0, y: 0 }, scale: 1 }, smaller)
        .scale,
    ).toBe(0.75);
    expect(transformMonsterSizes(undefined, smaller).hpPanelScale).toBe(0.75);
  });
});
