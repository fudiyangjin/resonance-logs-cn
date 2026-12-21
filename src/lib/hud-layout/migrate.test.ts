import { expect, it } from "vitest";
import {
  SETTINGS,
  createDefaultBuffGroup,
  createDefaultMinimapConfig,
  createDefaultMonitoringSettingsState,
  deepCloneSettings,
} from "../settings-store";
import { reconcileMonitoringState } from "../settings-migrations";
import {
  removeSkillProfileEverywhere,
  removeMonsterProfileEverywhere,
  removeDamageProfileEverywhere,
  setLoadoutSkillProfile,
  setLoadoutMonsterProfile,
  setLoadoutDamageProfile,
} from "../loadouts.svelte";
import { migrateDeviceLayouts } from "./migrate";
import { panelKey } from "./model";

it("moves the old monster buff width to the real default panel only", () => {
  const raw = createDefaultMonitoringSettingsState();
  raw.schemaVersion = 14;
  const monster = raw.monsterMonitor;
  monster.mirroredProfileId = monster.profiles[0]!.id;
  monster.panelStyle.rowWidth = 383;
  monster.monsterBuffPanels = [];
  const state = reconcileMonitoringState(raw);
  const owner = state.loadouts.items[0]!;
  const { panels } = state.loadouts.layoutsById[owner.id]!;
  expect(panels[panelKey(owner, "monster:buff:default")]?.width).toBe(383);
  expect(panels).not.toHaveProperty("monster:monsterBuffPanel");
  expect(state.monsterMonitor.panelStyle).not.toHaveProperty("rowWidth");
});

it("upgrades the actual mirrored v14 values, separating both screens and discarding stale measurements", () => {
  const raw = createDefaultMonitoringSettingsState();
  raw.schemaVersion = 14;
  const skill = raw.skillMonitor.profiles[0]!;
  const monster = raw.monsterMonitor.profiles[0]!;
  const id = "s/1";
  skill.id = id;
  skill.resourceSectionLayouts = {
    mana: { visible: false, scale: 1.2, position: { x: 10, y: 10 } },
  };
  raw.monsterMonitor.mirroredProfileId = monster.id;
  monster.overlayPositions.hpPanel = { x: 1, y: 2 };
  const at = { x: 101, y: 90 };
  raw.monsterMonitor.overlayPositions.hpPanel = at;
  raw.monsterMonitor.teammateCdPanelStyle.slots.five.nudge = { x: 6, y: 7 };
  raw.loadouts.activeId = "a";
  raw.loadouts.items = ["a", "b"].map((key) => ({
    id: key,
    name: key,
    skillProfileId: id,
    monsterProfileId: monster.id,
    damageProfileId: raw.skillDamage.profiles[0]!.id,
    liveProfileId: raw.liveMeter.profiles[0]!.id,
    starterPlaceholder: true,
    linkedTalentStageCfgId: null,
  }));
  const state = reconcileMonitoringState(raw, {
    mapPanel: { x: 12, y: 34, width: 280, scale: 1.3 },
  });
  const a = state.loadouts.layoutsById["a"]!.panels;
  const b = state.loadouts.layoutsById["b"]!.panels;
  expect(a).toEqual(b);
  expect(a["minimap:mapPanel"]).toEqual({
    position: { x: 12, y: 34 },
    scale: 1.3,
    width: 280,
  });
  const info = createDefaultMinimapConfig().infoPanel;
  expect(a["minimap:infoPanel"]?.position).toEqual({ x: info.x, y: info.y });
  expect(a["monster:hpPanel"]!.position).toEqual(at);
  expect(a["monster:hpPanel"]!.position).not.toBe(
    b["monster:hpPanel"]!.position,
  );
  expect(a["monster:teammateCdSlots:five"]?.nudge).toEqual({ x: 6, y: 7 });
  expect(
    state.monsterMonitor.teammateCdPanelStyle.slots.five,
  ).not.toHaveProperty("nudge");
  expect(state.skillMonitor.profiles[0]!.resourceSectionLayouts).toEqual({
    mana: { visible: false },
  });
  expect(state.loadouts.items[0]?.starterPlaceholder).toBe(false);
  const key = panelKey(state.loadouts.items[0]!, "game:resource:mana");
  expect(a[key]).toEqual({ scale: 1.2, position: { x: 10, y: 10 } });
  const pos = { displayId: "disconnected", x: 11, y: 9 };
  const box = { left: 101, top: 90, width: 100, height: 18 };
  const frame = {
    width: 1280,
    height: 720,
    monitorKey: "0,0",
    game: box,
    panels: [
      { at, box },
      { at: { x: 987, y: 654 }, box },
    ],
  };
  const legacy = {
    multiScreen: true,
    baseDisplayId: "base",
    placements: {
      ["game:" + id + "/game:resource:mana"]: pos,
      ["game:" + id + "/game:buff:-92"]: pos,
      "minimap/minimap:mapPanel": pos,
      "game:unused/game:buff:10": pos,
      "monster:unknown/monster:hpPanel": pos,
      ["monster:" + monster.id + "/monster:hpPanel"]: { ...pos, x: Infinity },
    },
  };
  const devices = migrateDeviceLayouts(state, legacy, frame);
  expect(devices.byLoadout["a"]!.placements).toEqual({
    [key]: pos,
    "minimap:mapPanel": pos,
  });
  expect(devices.byLoadout["a"]!.frame?.panels).toEqual([{ at, box }]);
  expect(devices.byLoadout["a"]!.frame).not.toBe(devices.byLoadout["b"]!.frame);
  devices.byLoadout["a"]!.placements[key]!.x = 99;
  expect(devices.byLoadout["b"]!.placements[key]!.x).toBe(11);
  const retry = migrateDeviceLayouts(state, { ...legacy, ...devices }, frame);
  expect(retry.byLoadout["a"]!.placements[key]!.x).toBe(11);
  expect(reconcileMonitoringState(deepCloneSettings(state))).toEqual(state);
});

it("stores both untouched minimap rectangles for subsequent window offset migration", () => {
  const raw = createDefaultMonitoringSettingsState();
  raw.schemaVersion = 14;
  const { loadouts } = reconcileMonitoringState(raw, {});
  const { panels } = loadouts.layoutsById[loadouts.activeId]!;
  const defaults = createDefaultMinimapConfig();
  for (const key of ["mapPanel", "infoPanel"] as const) {
    const { x, y, width, scale } = defaults[key];
    expect(panels["minimap:" + key]).toEqual({
      position: { x, y },
      width,
      scale,
    });
  }
});

it.each([
  { multiScreen: true, baseDisplayId: null },
  { multiScreen: false, baseDisplayId: "right" },
])(
  "protects the v14 starter when only display preferences changed ($multiScreen, $baseDisplayId)",
  (prefs) => {
    const raw = createDefaultMonitoringSettingsState();
    raw.schemaVersion = 14;
    raw.loadouts.activeId = "a";
    raw.loadouts.items = [
      {
        id: "a",
        name: "A",
        starterPlaceholder: true,
        skillProfileId: raw.skillMonitor.profiles[0]!.id,
        monsterProfileId: raw.monsterMonitor.mirroredProfileId,
        liveProfileId: raw.liveMeter.mirroredProfileId,
        damageProfileId: raw.skillDamage.profiles[0]!.id,
        linkedTalentStageCfgId: null,
      },
    ];
    const migrated = reconcileMonitoringState(raw);
    expect(migrated.loadouts.items[0]?.starterPlaceholder).toBe(true);
    const devices = migrateDeviceLayouts(migrated, prefs, null);
    expect(devices.byLoadout["a"]).toMatchObject({ ...prefs, placements: {} });
    expect(migrated.loadouts.items[0]?.starterPlaceholder).toBe(false);
  },
);

it.each(["manual binding", "automatic fallback"])(
  "transfers unbound v14 groups once after restart via %s",
  (mode) => {
    const raw = createDefaultMonitoringSettingsState();
    raw.schemaVersion = 14;
    const skill = raw.skillMonitor.profiles[0]!;
    const monster = raw.monsterMonitor.profiles[0]!;
    const damage = raw.skillDamage.profiles[0]!;
    raw.loadouts.activeId = mode === "automatic fallback" ? "b" : "a";
    raw.loadouts.items = ["a", "b"].map((id) => ({
      id,
      name: id,
      skillProfileId: skill.id,
      monsterProfileId: monster.id,
      damageProfileId: damage.id,
      liveProfileId: raw.liveMeter.profiles[0]!.id,
      starterPlaceholder: false,
      linkedTalentStageCfgId: null,
    }));

    // Identical profile ids across domains are valid and must not collide.
    const id = "unused/1";
    const group = {
      ...createDefaultBuffGroup(),
      position: { x: 12, y: 30 },
      iconSize: 65,
    };
    raw.skillMonitor.profiles.push({ ...skill, id, buffGroups: [group] });
    const other = deepCloneSettings(monster);
    const buff = other.monsterBuffPanels[0]!;
    buff.position = { x: 56, y: 78 };
    buff.scale = 1.3;
    buff.style.rowWidth = 180;
    raw.monsterMonitor.profiles.push({ ...other, id });
    const otherDamage = deepCloneSettings(damage);
    const numbers = otherDamage.groups[0]!;
    numbers.layout = { x: 99, y: 101, scale: 1.4 };
    raw.skillDamage.profiles.push({ ...otherDamage, id });
    const migrated = reconcileMonitoringState(raw);
    const buffKey = "game:buffGroup:" + group.id;
    const monsterKey = "monster:buff:" + buff.id;
    const damageKey = "damage:" + numbers.id;
    const side = { displayId: "side", x: 8, y: 9 };
    const local = migrateDeviceLayouts(
      migrated,
      {
        placements: {
          ["game:" + id + "/" + buffKey]: side,
          ["monster:" + id + "/" + monsterKey]: side,
          ["damage:" + id + "/" + damageKey]: side,
        },
      },
      null,
    );
    const previous = { ...SETTINGS.monitoring.state };
    const device = SETTINGS.hudDisplayLayout.state;
    const oldDevice = { ...device };
    try {
      Object.assign(
        SETTINGS.monitoring.state,
        reconcileMonitoringState(deepCloneSettings(migrated)),
      );
      Object.assign(device, deepCloneSettings(local));
      const state = SETTINGS.loadouts.state;
      expect(Object.keys(state.pendingLayouts ?? {})).toHaveLength(3);
      const fixed = state.layoutsById["b"]!.panels["monster:hpPanel"];
      if (mode === "automatic fallback") {
        removeSkillProfileEverywhere(skill.id);
        removeMonsterProfileEverywhere(monster.id);
        removeDamageProfileEverywhere(damage.id);
      } else {
        for (const bind of [
          setLoadoutSkillProfile,
          setLoadoutMonsterProfile,
          setLoadoutDamageProfile,
        ]) {
          bind("b", id);
          bind("a", id);
        }
      }
      const b = state.items[1]!;
      const owned = state.layoutsById["b"]!.panels;
      expect(owned["monster:hpPanel"]).toEqual(fixed);
      expect(owned[panelKey(b, buffKey)]).toEqual({
        position: group.position,
        iconSize: 65,
      });
      expect(owned[panelKey(b, monsterKey)]).toEqual({
        position: buff.position,
        scale: 1.3,
        width: 180,
      });
      expect(owned[panelKey(b, damageKey)]).toEqual({
        position: { x: 99, y: 101 },
        scale: 1.4,
      });
      for (const target of [buffKey, monsterKey, damageKey]) {
        const key = panelKey(b, target);
        expect(device.byLoadout["b"]!.placements[key]).toEqual(side);
        expect(device.byLoadout["a"]!.placements[key]).toBeUndefined();
        expect(state.layoutsById["a"]!.panels[key]).toBeUndefined();
      }
      expect(state.pendingLayouts).toEqual({});
      expect(device.pendingPlacements).toEqual({});
    } finally {
      Object.assign(SETTINGS.monitoring.state, previous);
      delete device.pendingPlacements;
      Object.assign(device, oldDevice);
    }
  },
);
