import { afterEach, beforeEach, expect, it } from "vitest";
import { patchPanel, readPanel } from "$lib/hud-layout/layouts.svelte";
import {
  activeLoadout,
  createLoadout,
  switchLoadout,
} from "$lib/loadouts.svelte";
import {
  createRowStyle,
  panelRowStyle,
  panelWidthControl,
  updateRowStyle,
} from "$lib/row-styles.svelte";
import {
  SETTINGS,
  createDefaultMonitoringSettingsState,
} from "$lib/settings-store";
import { activeSkillDamageProfile } from "$lib/skill-damage-profile.svelte";
import { defaultSkillDamageLayout } from "$lib/skill-damage-settings";
import {
  damageLayoutTargets,
  resetSkillDamagePositions,
  resetSkillDamageSizes,
} from "../damage-overlay/damage-layout";
import {
  minimapLayoutTargets,
  minimapPanelTarget,
  resetMinimapPositions,
  resetMinimapSizes,
} from "../minimap-overlay/minimap-state.svelte";
import {
  hpPanelStyle,
  monsterLayoutTargets,
  monsterPanelStyle,
  monsterPanelTarget,
  resetMonsterOverlayPositions,
  resetMonsterOverlaySizes,
  teammateCdSlotsTarget,
} from "../monster-overlay/monster-layout.svelte";

const state = SETTINGS.monitoring.state;
const original = { ...state };
const displays = SETTINGS.hudDisplayLayout.state;
const originalLocal = displays.byLoadout;
let a: string;
let b: string;

beforeEach(() => {
  Object.assign(state, createDefaultMonitoringSettingsState());
  displays.byLoadout = {};
  a = createLoadout({ name: "A" });
  b = createLoadout({ ...activeLoadout()!, name: "B", activate: false });
});
afterEach(() => {
  Object.assign(state, original);
  displays.byLoadout = originalLocal;
});

it("keeps hidden monster panels and text widths independent with one shared monster profile", () => {
  const panels = monsterLayoutTargets();
  const hp = monsterPanelTarget("hpPanel");
  const panel = state.monsterMonitor.monsterBuffPanels[0]!;
  const buff = panels.find(
    (target) => target.id === `monster:buff:${panel.id}`,
  )!;
  expect(panels.map((target) => target.id)).toContain(hp.id);
  expect(panels.filter((target) => target.attached)).toHaveLength(2);
  const initial = JSON.stringify(state.monsterMonitor);
  const start = hp.position;
  hp.move({ x: 125, y: 310 });
  hp.resize(1.6);
  patchPanel(hp.id, { width: 420 });
  patchPanel(buff.id, { width: 330 });
  buff.move({ x: 212, y: 435 });
  expect(hpPanelStyle().rowWidth).toBe(420);
  expect(monsterPanelStyle(panel).rowWidth).toBe(330);
  switchLoadout(b);
  expect(hp.position).toEqual(start);
  expect(hp.size?.value).toBe(1);
  expect(hpPanelStyle().rowWidth).toBeUndefined();
  expect(monsterPanelStyle(panel).rowWidth).toBeUndefined();
  buff.move({ x: 71, y: 59 });
  switchLoadout(a);
  expect(hp.position).toEqual({ x: 125, y: 310 });
  expect(buff.position).toEqual({ x: 212, y: 435 });
  resetMonsterOverlayPositions();
  expect(hp.position).toEqual(start);
  expect(hp.size?.value).toBe(1.6);
  expect(hpPanelStyle().rowWidth).toBe(420);
  resetMonsterOverlaySizes();
  expect(hpPanelStyle().rowWidth).toBeUndefined();
  expect(readPanel(buff.id, b).position).toEqual({ x: 71, y: 59 });
  expect(JSON.stringify(state.monsterMonitor)).toBe(initial);
});

it("keeps shared typography but ignores width when following and editing a shared style", () => {
  const style = { fontSize: 14, gap: 3, rowWidth: 320 };
  const rowStyleId = createRowStyle("Group", style);
  const applied = () =>
    panelRowStyle({ ...style, rowStyleId }, "monster:hpPanel");
  patchPanel("monster:hpPanel", { width: 375 });
  expect(applied().rowWidth).toBe(375);
  switchLoadout(b);
  expect(applied().rowWidth).toBeUndefined();
  updateRowStyle(rowStyleId, { fontSize: 22, rowHeight: 36, rowWidth: 450 });
  switchLoadout(a);
  expect(applied()).toMatchObject({
    fontSize: 22,
    rowHeight: 36,
    rowWidth: 375,
  });
  expect(state.skillMonitor.rowStyles[0]).not.toHaveProperty("rowWidth");
});

it("commits a delayed width edit to the original loadout and group only", () => {
  const id = "monster:buff:default";
  const control = panelWidthControl(id);
  switchLoadout(b);
  control.onchange(325);
  expect(readPanel(id, a).width).toBe(325);
  expect(readPanel(id).width).toBeUndefined();
  state.loadouts.items.find((item) => item.id === a)!.monsterProfileId =
    "different";
  control.onchange(400);
  expect(readPanel(id, a).width).toBeUndefined();
});

it("stores the attached CD grid offset per loadout and grid in game UI units", () => {
  const game = () => ({ left: 0, top: 0, width: 960, height: 540 });
  const five = teammateCdSlotsTarget("five", game);
  const twenty = teammateCdSlotsTarget("twenty", game);
  const start = five.position;
  five.move({ x: start.x - 10, y: start.y + 6 });
  expect(readPanel(five.id)).toEqual({ nudge: { x: -20, y: 12 } });
  expect(five.offset).toEqual({ x: -10, y: 6 });
  expect(twenty.offset).toEqual({ x: 0, y: 0 });
  switchLoadout(b);
  expect(five.position).toEqual(start);
  five.move({ x: start.x, y: start.y + 3 });
  switchLoadout(a);
  five.reset();
  expect(five.position).toEqual(start);
  expect(readPanel(five.id, b).nudge).toEqual({ x: 0, y: 6 });
});

it("uses the shared damage group's direction but keeps its layout and resets local", () => {
  const profile = activeSkillDamageProfile()!;
  profile.enabled = false;
  const group = profile.groups[0]!;
  group.scrollDirection = "down";
  const damage = damageLayoutTargets()[0]!;
  const { x, y } = defaultSkillDamageLayout();
  expect(damage.anchor).toBe("top");
  damage.move({ x: 51, y: 91 });
  damage.resize(1.4);
  switchLoadout(b);
  expect(damage.position).toEqual({ x, y });
  expect(damage.size?.value).toBe(1);
  group.scrollDirection = "up";
  damage.move({ x: 22, y: 23 });
  damage.resize(0.8);
  switchLoadout(a);
  expect(damage.anchor).toBe("bottom");
  expect(damage.position).toEqual({ x: 51, y: 91 });
  resetSkillDamageSizes();
  expect(damage.size?.value).toBe(1);
  expect(damage.position).toEqual({ x: 51, y: 91 });
  resetSkillDamagePositions();
  expect(damage.position).toEqual({ x, y });
  expect(readPanel(damage.id, b)).toEqual({
    position: { x: 22, y: 23 },
    scale: 0.8,
  });
  expect(group).not.toHaveProperty("layout");
});

it("resets only the current loadout's minimap position or size", () => {
  expect(minimapLayoutTargets().map((panel) => panel.id)).toEqual([
    "minimap:mapPanel",
    "minimap:infoPanel",
  ]);
  const map = minimapPanelTarget("mapPanel");
  const info = minimapPanelTarget("infoPanel");
  map.move({ x: 4, y: 5 });
  map.resize(1.4);
  patchPanel(map.id, { width: 360 });
  switchLoadout(b);
  expect(map.width).toBe(340);
  expect(map.size?.value).toBe(1);
  expect(info.width).toBe(300);
  info.move({ x: 11, y: 17 });
  switchLoadout(a);
  resetMinimapPositions();
  expect(map.position).toEqual({ x: 24, y: 24 });
  expect(map.width).toBe(360);
  expect(map.size?.value).toBe(1.4);
  resetMinimapSizes();
  expect(map.width).toBe(340);
  expect(map.size?.value).toBe(1);
  expect(readPanel(info.id, b).position).toEqual({ x: 11, y: 17 });
});
