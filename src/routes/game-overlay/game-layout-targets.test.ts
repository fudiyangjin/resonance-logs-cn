import { beforeEach, describe, expect, it, vi } from "vitest";
import { SETTINGS, createDefaultLoadoutsState } from "$lib/settings-store";
import {
  panelStorageKey,
  patchPanel,
  readPanel,
  saveLocalLayout,
} from "$lib/hud-layout/layouts.svelte";
import { hudViewport } from "../hud-overlay/hud-viewport.svelte";
import {
  followWindow,
  membersOnScreen,
  moveMembers,
} from "../hud-overlay/panel-list";
import {
  buffGroupTarget,
  fixedGroupTarget,
  gameLayoutTargets,
  iconBuffTarget,
  resourceSectionTarget,
  skillCdRegionTarget,
} from "./game-layout-targets";
import {
  resetOverlayPositions,
  resetOverlaySizes,
} from "./overlay-layout.svelte";

vi.mock("@tauri-store/svelte", () => ({
  RuneStore: class {
    constructor(
      _name: string,
      public state: unknown,
    ) {}
  },
}));

vi.mock("../monster-overlay/monster-layout.svelte", () => ({
  monsterLayoutTargets: () => [],
}));
vi.mock("../minimap-overlay/minimap-state.svelte", () => ({
  minimapLayoutTargets: () => [],
}));
vi.mock("../damage-overlay/damage-layout", () => ({
  damageLayoutTargets: () => [],
}));

// Keep the display lists independent of the live feed. The layout readers
// and writers are the same ones the HUD and settings windows use.
vi.mock("./overlay-profile.svelte", () => ({
  activeProfile: () => ({ id: "shared" }),
  buffAliases: () => ({}),
  skillCdRegions: () => [{ id: "one" }, { id: "two" }],
  customPanelGroups: () => [{ id: "custom" }],
  resourceSections: () => [
    { key: "bar:1:2", layout: { position: { x: 40, y: 170 }, visible: false } },
    { key: "professionCount", layout: { position: { x: 40, y: 234 } } },
  ],
  monitoredBuffIds: () => [7, 8, 9],
  monitoredBuffCategories: () => ["food"],
}));

vi.mock("./overlay-display.svelte", () => ({
  normalizedBuffGroups: () => [{ id: "group" }],
  individualMonitorAllGroup: () => ({ id: "all" }),
  // The live list sorts the category before the explicit pick.
  iconDisplayBuffs: () => [{ baseId: 5 }, { baseId: 7 }],
  individualModeIconBuffs: () => [
    { baseId: 7, isPlaceholder: true },
    { baseId: 5, categoryKey: "food" },
  ],
}));

const rect = { left: 0, top: 0, width: 1920, height: 1080 };
const base = { id: "main", physical: rect, canvas: rect };
const sideRect = { ...rect, left: rect.width };
const side = { id: "right", physical: sideRect, canvas: sideRect };

beforeEach(() => {
  hudViewport.layout = {
    baseScreen: base,
    screens: [base, side],
    bounds: { ...rect, width: rect.width * 2 },
    scale: 1,
    zoom: 1,
    monitor: { key: base.id, x: 0, y: 0, width: 1920, height: 1080, scale: 1 },
  };
  SETTINGS.hudDisplayLayout.state.byLoadout = {};
  Object.assign(SETTINGS.loadouts.state, createDefaultLoadoutsState(), {
    activeId: "A",
    items: ["A", "B"].map((id) => ({
      id,
      skillProfileId: "shared",
    })),
  });
});

describe("skill HUD layout targets", () => {
  it("resolves existing target objects against the active loadout", () => {
    const group = buffGroupTarget("group");
    const fixed = fixedGroupTarget("textBuffPanel");
    const profile = SETTINGS.skillMonitor.state.profiles[0];
    group.move({ x: 17, y: 61 });
    group.resize(62);
    fixed.resize(1.4);
    SETTINGS.loadouts.state.activeId = "B";
    expect(group.position).toEqual({ x: 40, y: 310 });
    expect(group.size?.value).toBe(44);
    expect(fixed.size?.value).toBe(1);
    group.resize(71);
    SETTINGS.loadouts.state.activeId = "A";
    expect(group.position).toEqual({ x: 17, y: 61 });
    expect(group.size?.value).toBe(62);
    expect(fixed.size?.value).toBe(1.4);
    resetOverlayPositions();
    expect(group.position).toEqual({ x: 40, y: 310 });
    expect(group.size?.value).toBe(62);
    resetOverlaySizes();
    expect(fixed.size?.value).toBe(1);
    expect(readPanel(group.id, "B")).toEqual({ iconSize: 71 });
    expect(SETTINGS.skillMonitor.state.profiles[0]).toBe(profile);
  });

  it("enumerates hidden groups and positioned icons once without mounting panels or writing", () => {
    patchPanel("game:buff:8", { position: { x: 12, y: 34 } });
    const before = JSON.stringify(SETTINGS.loadouts.state);
    const ids = gameLayoutTargets().map((target) => target.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(
      expect.arrayContaining([
        "game:textBuffPanel",
        "game:skillCd:two",
        "game:customPanel:custom",
        "game:resourceGroup",
        "game:resource:bar:1:2",
        "game:buffGroup:group",
        "game:individualAllGroup",
        "game:buff:7",
        "game:buff:8",
        "game:category:food",
      ]),
    );
    expect(ids).not.toContain("game:buff:9");
    expect(skillCdRegionTarget("two").position).toEqual({ x: 80, y: 80 });
    expect(JSON.stringify(SETTINGS.loadouts.state)).toBe(before);
  });

  it("shares the rendered grid between unplaced explicit and category icons", () => {
    expect(iconBuffTarget({ baseId: 7 }).position).toEqual({ x: 40, y: 310 });
    expect(iconBuffTarget({ categoryKey: "food" }).position).toEqual({
      x: 98,
      y: 310,
    });
  });

  it("finds a hidden icon placed only on a second display in the current layout", () => {
    const id = "game:buff:8";
    saveLocalLayout({
      multiScreen: true,
      baseDisplayId: "main",
      placements: {
        [panelStorageKey(id)]: { displayId: "right", x: 210, y: 321 },
      },
    });
    expect(readPanel(id)).toEqual({});
    const members = membersOnScreen(side);
    expect(members.get(id)?.position).toEqual({ x: 2130, y: 321 });
    moveMembers("A", side, members, { x: 5, y: 8 });
    expect(membersOnScreen(side).get(id)?.position).toEqual({
      x: 2135,
      y: 329,
    });
    expect(readPanel(id)).toEqual({});
    SETTINGS.loadouts.state.activeId = "B";
    expect(gameLayoutTargets().some((target) => target.id === id)).toBe(false);
    SETTINGS.loadouts.state.activeId = "A";
    SETTINGS.loadouts.state.items[0]!.skillProfileId = "other";
    expect(gameLayoutTargets().some((target) => target.id === id)).toBe(false);
  });

  it("moves and scales the resource root once while preserving partial section overrides", () => {
    const root = "game:resourceGroup";
    const stacked = "game:resource:bar:1:2";
    const positioned = "game:resource:professionCount";
    patchPanel(stacked, { scale: 1.2 });
    patchPanel(positioned, { position: { x: 300, y: 400 } });
    moveMembers("A", base, membersOnScreen(base), { x: 20, y: 30 });
    expect(readPanel(root)).toEqual({ position: { x: 60, y: 200 } });
    expect(readPanel(stacked)).toEqual({ scale: 1.2 });
    expect(readPanel(positioned)).toEqual({ position: { x: 320, y: 430 } });

    followWindow({
      point: ({ x, y }) => ({ x: x - 10, y: y + 20 }),
      icon: (value) => value,
      resizes: true,
      scale: (value) => value * 2,
    });
    expect(readPanel(root)).toEqual({ position: { x: 50, y: 220 }, scale: 2 });
    expect(readPanel(stacked)).toEqual({ scale: 2.4 });
    expect(readPanel(positioned)).toEqual({ position: { x: 310, y: 450 } });
    expect(resourceSectionTarget("professionCount").size?.value).toBe(2);
    resetOverlayPositions();
    expect(readPanel(root)).toEqual({ scale: 2 });
    expect(readPanel(positioned)).toEqual({});
    resetOverlaySizes();
    expect(readPanel(root)).toEqual({});
    expect(readPanel(stacked)).toEqual({});
  });

  it("isolates reused ids when switching subprofiles and restores resource inheritance", () => {
    const region = skillCdRegionTarget("two");
    const owner = SETTINGS.loadouts.state.items[0]!;
    region.move({ x: 200, y: 170 });
    owner.skillProfileId = "other";
    expect(region.position).toEqual({ x: 80, y: 80 });
    owner.skillProfileId = "shared";
    expect(region.position).toEqual({ x: 200, y: 170 });
    const section = resourceSectionTarget("bar:1:2");
    patchPanel("game:resourceGroup", { scale: 1.6 });
    expect(section.size?.value).toBe(1.6);
    section.resize(2);
    expect(section.size?.value).toBe(2);
    section.reset();
    expect(section.size?.value).toBe(1.6);
    expect(readPanel(section.id)).toEqual({});
  });
});
