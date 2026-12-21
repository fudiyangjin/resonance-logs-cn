import {
  activeSkillDamageProfile,
  addDamageGroup,
  removeDamageGroup,
} from "../skill-damage-profile.svelte";
import {
  createDamageGroupContent,
  defaultSkillDamageLayout,
} from "../skill-damage-settings";
import { skillDamageGroupTarget } from "../../routes/damage-overlay/damage-layout";
import {
  beginHudEditSession,
  endHudEditSession,
  revertHudEditSession,
} from "../../routes/hud-overlay/hud-edit-session";
import {
  commitComposites,
  updateActiveProfile,
} from "../skill-monitor-profile.svelte";
import { createThrottledCommit } from "../color-field";
import { afterEach, beforeEach, expect, it } from "vitest";
import {
  activeLoadout,
  createLoadout,
  duplicateLoadout,
  exportLoadout,
  findLoadout,
  importLoadout,
  removeLoadout,
  shouldShowFirstRunPrompt,
  switchLoadout,
} from "../loadouts.svelte";
import { parseLoadoutExport } from "../loadout-import";
import {
  createMonsterBuffContent,
  initialBuffPanelPosition,
  setMonsterBuffEntry,
} from "../monster-buff-panels";
import { updateMonsterMonitor } from "../monster-monitor-profile.svelte";
import { patchMonsterPanelStyle } from "../monster-panel-styles";
import { panelWidthControl } from "../row-styles.svelte";
import {
  migrateLegacyMonitoringState,
  reconcileMonitoringState,
} from "../settings-migrations";
import {
  SETTINGS,
  createDefaultBuffContent,
  createDefaultLiveMeterProfileData,
  createDefaultMonitoringSettingsState,
} from "../settings-store";
import { readProfileSet } from "../share/profile-set";
import { addBuffGroup, removeBuffGroup } from "../skill-buff-display";
import { fixedGroupTarget } from "../../routes/game-overlay/game-layout-targets";
import {
  movePanel,
  panelPlacement,
} from "../../routes/hud-overlay/hud-placement";
import { hudViewport } from "../../routes/hud-overlay/hud-viewport.svelte";
import {
  membersOnScreen,
  moveMembers,
} from "../../routes/hud-overlay/panel-list";
import {
  hpPanelStyle,
  monsterBuffPanelTarget,
  monsterPanelTarget,
} from "../../routes/monster-overlay/monster-layout.svelte";
import {
  panelFieldControl,
  patchPanel,
  localLayout,
  readPanel,
  saveLocalLayout,
} from "./layouts.svelte";
import { frameOn, rememberLayoutFrame, storedLayoutFrame } from "./local-frame";
import { migrateDeviceLayouts } from "./migrate";
import { panelKey } from "./model";

const state = SETTINGS.monitoring.state;
const displays = SETTINGS.hudDisplayLayout.state;
const previous = { ...state };
const previousDevices = displays.byLoadout;
const previousViewport = hudViewport.layout;

const rect = { left: 0, top: 0, width: 1920, height: 1080 };
const right = { ...rect, left: rect.width };
const base = { id: "base", physical: rect, canvas: rect };
const side = { id: "right", physical: right, canvas: right };
const monitor = {
  key: "base",
  x: 0,
  y: 0,
  width: 1920,
  height: 1080,
  scale: 1,
};

function persisted<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

/** Recreate both stores from their actual on-disk shape. */
function restart() {
  const monitoring = reconcileMonitoringState(persisted(state));
  // Startup migrates old screen assignments just once. Subsequent launches
  // read the local store normally, alongside the reconciled monitoring data.
  const device = persisted(displays);
  Object.assign(state, monitoring);
  displays.byLoadout = device.byLoadout;
}

beforeEach(() => {
  const defaults = createDefaultMonitoringSettingsState();
  const fresh = migrateLegacyMonitoringState(
    {
      skillMonitor: { ...defaults.skillMonitor, activeProfileIndex: 0 },
      monsterMonitor: defaults.monsterMonitor,
      loadouts: { ...defaults.loadouts, schemaVersion: 0 },
    },
    createDefaultLiveMeterProfileData(),
  );
  Object.assign(state, fresh);
  displays.byLoadout = migrateDeviceLayouts(fresh, {}, null).byLoadout;
  hudViewport.layout = {
    baseScreen: base,
    screens: [base, side],
    bounds: { ...rect, width: 3840 },
    scale: 1,
    zoom: 1,
    monitor,
  };
});

afterEach(() => {
  endHudEditSession();
  Object.assign(state, previous);
  displays.byLoadout = previousDevices;
  hudViewport.layout = previousViewport;
});

it.each([base, side])(
  "protects the starter after moving just one panel on $id",
  (screen) => {
    expect(shouldShowFirstRunPrompt()).toBe(true);
    restart();
    expect(shouldShowFirstRunPrompt()).toBe(true);
    const hp = monsterPanelTarget("hpPanel");
    const position = { x: screen.canvas.left + 250, y: 361 };
    movePanel(hp, position, screen);
    expect(activeLoadout()?.starterPlaceholder).toBe(false);
    restart();
    expect(shouldShowFirstRunPrompt()).toBe(false);
    expect(panelPlacement(hp).position).toEqual(position);
  },
);

it("splits a legacy shared layout, including its effective width and local screen assignment", () => {
  const old = createDefaultMonitoringSettingsState();
  old.schemaVersion = 14;
  old.loadouts.activeId = "A";
  old.loadouts.items = ["A", "B"].map((id) => ({
    id,
    name: id,
    skillProfileId: old.skillMonitor.profiles[0]!.id,
    monsterProfileId: old.monsterMonitor.mirroredProfileId,
    liveProfileId: old.liveMeter.mirroredProfileId,
    damageProfileId: old.skillDamage.profiles[0]!.id,
    starterPlaceholder: false,
    linkedTalentStageCfgId: null,
  }));
  old.monsterMonitor.overlayPositions.hpPanel = { x: 86, y: 203 };
  old.monsterMonitor.hpPanelStyle.rowWidth = 175;
  old.monsterMonitor.hpPanelStyle.rowStyleId = "shared";
  old.skillMonitor.rowStyles = [
    { id: "shared", name: "Shared", gap: 3, fontSize: 16, rowWidth: 290 },
  ];
  const migrated = reconcileMonitoringState(persisted(old), {
    mapPanel: { x: 78, y: 93, scale: 1.3, width: 312 },
  });
  Object.assign(state, migrated);
  const hp = monsterPanelTarget("hpPanel");
  const legacyKey = `monster:${old.monsterMonitor.mirroredProfileId}/${hp.id}`;
  displays.byLoadout = migrateDeviceLayouts(
    migrated,
    {
      multiScreen: true,
      baseDisplayId: base.id,
      placements: { [legacyKey]: { displayId: side.id, x: 42, y: 111 } },
    },
    frameOn(monitor, rect),
  ).byLoadout;
  expect(hpPanelStyle().rowWidth).toBe(290);
  expect(state.skillMonitor.rowStyles[0]).not.toHaveProperty("rowWidth");
  expect(panelPlacement(hp).secondary).toBe(true);
  movePanel(hp, { x: 601, y: 63 }, base);
  panelWidthControl(hp.id).onchange(365);
  restart();
  expect(panelPlacement(hp).secondary).toBe(false);
  expect(hpPanelStyle().rowWidth).toBe(365);
  switchLoadout("B");
  expect(hp.position).toEqual({ x: 86, y: 203 });
  expect(hpPanelStyle().rowWidth).toBe(290);
  expect(panelPlacement(hp).position).toEqual({ x: 1962, y: 111 });
  expect(readPanel("minimap:mapPanel")).toEqual({
    position: { x: 78, y: 93 },
    scale: 1.3,
    width: 312,
  });
});

it("moves hidden panels on the starting screen only, even when all four profiles are shared", () => {
  const a = activeLoadout()!;
  const b = createLoadout({ ...a, name: "B", activate: false });
  const otherLayout = persisted(state.loadouts.layoutsById[b]);
  const otherDevice = persisted(localLayout(b));
  const hp = monsterPanelTarget("hpPanel");
  const text = fixedGroupTarget("textBuffPanel");
  saveLocalLayout({
    ...localLayout(),
    multiScreen: true,
    baseDisplayId: base.id,
  });
  movePanel(hp, { x: 2173, y: 412 }, side);
  const originalHp = hp.position;
  const originalText = text.position;
  const members = membersOnScreen(base);
  expect(members.has(hp.id)).toBe(false);
  expect(members.has("monster:teammateCdSlots:five")).toBe(false);
  expect(members.has("minimap:mapPanel")).toBe(true);
  const delta = { x: 33, y: 48 };
  moveMembers(a.id, base, members, delta);
  expect(text.position).toEqual({
    x: originalText.x + 33,
    y: originalText.y + 48,
  });
  expect(readPanel("minimap:mapPanel").position).toEqual({ x: 57, y: 72 });
  expect(panelPlacement(hp).position).toEqual({ x: 2173, y: 412 });
  const rightPanels = membersOnScreen(side);
  moveMembers(a.id, side, rightPanels, delta);
  expect(panelPlacement(hp).position).toEqual({ x: 2206, y: 460 });
  expect(hp.position).toEqual(originalHp);

  // A pointer-up from A may still be queued when the active spec changes.
  switchLoadout(b);
  moveMembers(a.id, base, members, { x: 200, y: 255 });
  moveMembers(a.id, side, rightPanels, { x: 200, y: 255 });
  expect(state.loadouts.layoutsById[b]).toEqual(otherLayout);
  expect(localLayout(b)).toEqual(otherDevice);
  restart();
  switchLoadout(a.id);
  expect(panelPlacement(hp).position).toEqual({ x: 2206, y: 460 });
  expect(text.position).toEqual({
    x: originalText.x + 33,
    y: originalText.y + 48,
  });
});

it("copies an inactive loadout with its screen assignments and keeps shared content independent of layout", () => {
  const a = activeLoadout()!;
  const hp = monsterPanelTarget("hpPanel");
  const text = fixedGroupTarget("textBuffPanel");
  const panelId = state.monsterMonitor.monsterBuffPanels[0]!.id;
  const buff = monsterBuffPanelTarget(panelId);
  saveLocalLayout({
    ...localLayout(),
    multiScreen: true,
    baseDisplayId: base.id,
  });
  rememberLayoutFrame(frameOn(monitor, rect));
  const primary = { x: 127, y: 381 };
  const secondary = { x: 2053, y: 294 };
  movePanel(hp, primary, base);
  hp.resize(1.4);
  panelWidthControl(hp.id).onchange(372);
  text.move({ x: 95, y: 136 });
  text.resize(1.2);
  panelWidthControl(text.id).onchange(305);
  buff.move({ x: 517, y: 49 });
  movePanel(buff, secondary, side);
  expect(panelPlacement(buff).secondary).toBe(true);
  const b = createLoadout({
    name: "B",
    skillProfileId: a.skillProfileId,
    monsterProfileId: a.monsterProfileId,
  });
  expect(panelPlacement(buff).secondary).toBe(false);
  expect(storedLayoutFrame()).toBeNull();
  movePanel(hp, { x: 707, y: 132 }, base);
  hp.resize(0.9);
  panelWidthControl(hp.id).onchange(257);
  text.move({ x: 401, y: 531 });
  updateMonsterMonitor((monster) => ({
    ...patchMonsterPanelStyle(monster, "hp", { fontSize: 19 }),
    monsterBuffPanels: setMonsterBuffEntry(
      monster.monsterBuffPanels,
      101,
      panelId,
      "global",
    ),
  }));
  const copyId = duplicateLoadout(a.id)!;
  const copy = findLoadout(copyId)!;
  expect(activeLoadout()?.id).toBe(b);
  expect(copy.skillProfileId).not.toBe(a.skillProfileId);
  expect(copy.monsterProfileId).not.toBe(a.monsterProfileId);
  expect(localLayout(copyId).placements[panelKey(copy, buff.id)]).toEqual({
    displayId: side.id,
    x: 133,
    y: 294,
  });
  expect(localLayout(copyId).placements[panelKey(a, buff.id)]).toBeUndefined();
  switchLoadout(copyId);
  expect(storedLayoutFrame()?.game).toEqual(rect);
  expect(panelPlacement(buff).position).toEqual(secondary);
  expect(hp.position).toEqual(primary);
  expect(hpPanelStyle()).toMatchObject({ fontSize: 19, rowWidth: 372 });
  expect(text.position).toEqual({ x: 95, y: 136 });
  movePanel(buff, { x: 2353, y: 331 }, side);
  hp.move({ x: 15, y: 16 });
  updateMonsterMonitor((monster) =>
    patchMonsterPanelStyle(monster, "hp", { fontSize: 17 }),
  );
  switchLoadout(b);
  restart();
  expect(activeLoadout()?.id).toBe(b);
  expect(hp.position).toEqual({ x: 707, y: 132 });
  expect(hp.size?.value).toBe(0.9);
  expect(hpPanelStyle()).toMatchObject({ fontSize: 19, rowWidth: 257 });
  expect(text.position).toEqual({ x: 401, y: 531 });
  expect(state.monsterMonitor).not.toHaveProperty("overlayPositions");
  expect(state.monsterMonitor.hpPanelStyle).not.toHaveProperty("rowWidth");
  expect(state.monsterMonitor.monsterBuffPanels[0]).not.toHaveProperty(
    "position",
  );
  expect(state.skillMonitor.profiles[0]).not.toHaveProperty("overlayPositions");

  // Both the sharing dialog and a legacy file must read A even while B is active.
  const shared = readProfileSet(findLoadout(a.id)!)!;
  expect(shared.monster.overlayPositions.hpPanel).toEqual(primary);
  expect(shared.monster.hpPanelStyle.rowWidth).toBe(372);
  const parsed = parseLoadoutExport(persisted(exportLoadout(a.id)));
  if (!parsed.success) throw new Error(parsed.issues.join("\n"));
  expect(parsed.output.skillProfile.overlayPositions.textBuffPanel).toEqual({
    x: 95,
    y: 136,
  });
  expect(parsed.output.skillProfile.textBuffPanelStyle?.rowWidth).toBe(305);
  expect(parsed.output.monsterProfile.monsterBuffPanels[0]?.position).toEqual({
    x: 517,
    y: 49,
  });
  const imported = importLoadout(parsed.output);
  expect(activeLoadout()?.id).toBe(b);
  expect(readPanel(hp.id, imported)).toMatchObject({
    position: primary,
    scale: 1.4,
    width: 372,
  });
  expect(readPanel(text.id, imported)).toMatchObject({
    position: { x: 95, y: 136 },
    scale: 1.2,
    width: 305,
  });
  expect(localLayout(imported).placements).toEqual({});
  switchLoadout(a.id);
  expect(panelPlacement(buff).position).toEqual(secondary);
  expect(hp.position).toEqual(primary);
  removeLoadout(a.id);
  expect(state.loadouts.layoutsById[a.id]).toBeUndefined();
  expect(displays.byLoadout[a.id]).toBeUndefined();
  expect(activeLoadout()?.id).toBe(b);
  expect(hpPanelStyle().fontSize).toBe(19);
  removeLoadout(b);
  expect(
    state.skillMonitor.profiles.some((p) => p.id === a.skillProfileId),
  ).toBe(false);
  expect(
    state.monsterMonitor.profiles.some((p) => p.id === a.monsterProfileId),
  ).toBe(false);
  restart();
  expect(activeLoadout()?.id).toBe(copyId);
  expect(hp.position).toEqual({ x: 15, y: 16 });
  expect(hpPanelStyle().fontSize).toBe(17);
  expect(panelPlacement(buff).position).toEqual({ x: 2353, y: 331 });
  expect(readPanel(hp.id, imported).position).toEqual(primary);
  expect(Object.keys(displays.byLoadout).sort()).toEqual(
    [copyId, imported].sort(),
  );
});

it("binds a pending icon slider value to the loadout where editing began", () => {
  const a = activeLoadout()!;
  const b = createLoadout({ ...a, name: "B", activate: false });
  const id = "game:buffGroup:shared";
  const input = createThrottledCommit(
    panelFieldControl(id, "iconSize").onchange,
  );
  input.push(48);
  input.push(72);
  switchLoadout(b);
  input.flush();
  expect(readPanel(id, a.id)).toEqual({ iconSize: 72 });
  expect(readPanel(id, b)).toEqual({});
});

it("reordering shared buff groups keeps both implicit positions and explicit per-loadout sizes", () => {
  const a = activeLoadout()!;
  const b = createLoadout({ ...a, name: "B", activate: false });
  const first = createDefaultBuffContent("First", 1);
  const second = createDefaultBuffContent("Second", 2);
  const id = "game:buffGroup:" + second.id;
  updateActiveProfile((profile) => ({
    ...profile,
    buffGroups: [first, second],
  }));
  patchPanel(id, { position: { x: 300, y: 200 }, iconSize: 72 });
  patchPanel(id, { iconSize: 32 }, b);
  updateActiveProfile((profile) => ({
    ...profile,
    buffGroups: [second, first],
  }));
  restart();
  expect(readPanel(id, a.id)).toEqual({
    position: { x: 300, y: 200 },
    iconSize: 72,
  });
  expect(readPanel(id, b)).toEqual({
    position: { x: 80, y: 350 },
    iconSize: 32,
  });
  expect(readProfileSet(findLoadout(b)!)!.skill.buffGroups?.[0]).toMatchObject({
    id: second.id,
    position: { x: 80, y: 350 },
    iconSize: 32,
  });
});

it("reuses the first free damage slot in each loadout after deleting an earlier group", () => {
  const a = activeLoadout()!;
  const b = createLoadout({ ...a, name: "B", activate: false });
  const first = activeSkillDamageProfile()!.groups[0]!.id;
  const second = addDamageGroup("Second");
  removeDamageGroup(first);
  const saved = { position: { x: 500, y: 300 }, scale: 1.2 };
  patchPanel("damage:" + second, saved, b);
  const third = addDamageGroup("Third");
  restart();
  const surviving = skillDamageGroupTarget(second);
  const added = skillDamageGroupTarget(third);
  expect(surviving.position).toEqual({ x: 500, y: 420 });
  expect(added.position).toEqual({ x: 500, y: 300 });
  switchLoadout(b);
  expect(readPanel(surviving.id)).toEqual(saved);
  expect(added.position).toEqual({ x: 500, y: 420 });
  // Ordinary array defaults need no persisted override.
  expect(readPanel(added.id)).toEqual({});
});

it("fills a gap in shared buff grids without changing the surviving grid's size", () => {
  const a = activeLoadout()!;
  const b = createLoadout({ ...a, name: "B", activate: false });
  updateActiveProfile((profile) => ({
    ...profile,
    buffGroups: ["first", "second"].map((id) => ({
      ...createDefaultBuffContent(),
      id,
    })),
  }));
  patchPanel("game:buffGroup:second", { iconSize: 67 }, b);
  updateActiveProfile((profile) => removeBuffGroup(profile, "first"));
  updateActiveProfile(addBuffGroup);
  restart();
  for (const owner of [a.id, b]) {
    const groups = readProfileSet(findLoadout(owner)!)!.skill.buffGroups!;
    expect(groups.map((g) => g.position)).toEqual([
      { x: 80, y: 350 },
      { x: 40, y: 310 },
    ]);
  }
  expect(readPanel("game:buffGroup:second", b).iconSize).toBe(67);
});

it("avoids a monster buff panel manually moved to the next slot in only one loadout", () => {
  const a = activeLoadout()!;
  const b = createLoadout({ ...a, name: "B", activate: false });
  const first = state.monsterMonitor.monsterBuffPanels[0]!;
  patchPanel("monster:buff:" + first.id, {
    position: initialBuffPanelPosition(1),
  });
  updateMonsterMonitor((monster) => ({
    monsterBuffPanels: [
      ...monster.monsterBuffPanels,
      createMonsterBuffContent(first.style, "added", "Added"),
    ],
  }));
  restart();
  const target = monsterBuffPanelTarget("added");
  expect(target.position).toEqual(initialBuffPanelPosition(0));
  switchLoadout(b);
  expect(target.position).toEqual(initialBuffPanelPosition(1));
});

it("deleting a shared group preserves other panels at their original default positions through revert and restart", () => {
  const a = activeLoadout()!;
  const profile = activeSkillDamageProfile()!;
  const first = profile.groups[0]!;
  const next = createDamageGroupContent("Second");
  const { x, y } = defaultSkillDamageLayout(profile.groups.length);
  profile.groups = [...profile.groups, next];
  const b = createLoadout({ ...a, name: "B" });
  const target = skillDamageGroupTarget(next.id);
  target.resize(1.2);
  expect(target.position).toEqual({ x, y });
  switchLoadout(a.id);
  const removed = skillDamageGroupTarget(first.id);
  movePanel(removed, { x: 2000, y: 120 }, side);
  beginHudEditSession("base");
  target.move({ x: 82, y: 99 });
  removeDamageGroup(first.id);
  expect(revertHudEditSession()).toBe("base");
  expect(readPanel(removed.id)).toEqual({});
  expect(localLayout().placements[panelKey(a, removed.id)]).toBeUndefined();
  expect(target.position).toEqual({ x, y });
  expect(target.size?.value).toBe(1);
  switchLoadout(b);
  restart();
  expect(target.position).toEqual({ x, y });
  expect(exportLoadout(b)!.damageProfile!.groups[0]!.layout).toEqual({
    x,
    y,
    scale: 1.2,
  });
});

it("deleting a composite removes its positions, pixels and screen assignments from all owners and exports", () => {
  const owner = activeLoadout()!;
  const b = createLoadout({ ...owner, name: "B", activate: false });
  const skill = state.skillMonitor;
  skill.buffComposites = [
    { id: -120, name: "test", memberIds: [1, 2], minActive: 1, iconBuffId: 1 },
  ];
  skill.profiles[0]!.monitoredBuffIds = [-120, 123];
  const id = "game:buff:-120";
  const key = panelKey(owner, id);
  for (const target of [owner.id, b]) {
    patchPanel(id, { position: { x: 330, y: 332 }, iconSize: 37 }, target);
    patchPanel("game:buff:123", { iconSize: 40 }, target);
    localLayout(target).placements[key] = { displayId: "other", x: 15, y: 20 };
  }
  beginHudEditSession("base");
  commitComposites([]);
  expect(revertHudEditSession()).toBe("base");
  expect(skill.profiles[0]!.monitoredBuffIds).toEqual([123]);
  expect(skill.profiles[0]!.overlaySizes).not.toHaveProperty("iconBuffSizes");
  for (const target of [owner.id, b]) {
    expect(readPanel(id, target)).toEqual({});
    expect(readPanel("game:buff:123", target)).toEqual({ iconSize: 40 });
    expect(localLayout(target).placements[key]).toBeUndefined();
  }
  const exported = readProfileSet(owner)!.skill;
  expect(exported.overlayPositions.iconBuffPositions[-120]).toBeUndefined();
  expect(exported.overlaySizes.iconBuffSizes[-120]).toBeUndefined();
});
