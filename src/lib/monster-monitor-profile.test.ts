import { afterEach, expect, it } from "vitest";
import {
  createMonsterProfile,
  getMonsterProfileSnapshot,
  normalizeMonsterProfileStyles,
  replaceMonsterProfileData,
  switchMonsterProfile,
  updateMonsterMonitor,
} from "./monster-monitor-profile.svelte";
import { setMonsterBuffEntry } from "./monster-buff-panels";
import { monsterContent, type MonsterDataContent } from "./profile-content";
import {
  createDefaultMonsterMonitorProfile,
  createDefaultMonsterMonitorState,
  SETTINGS,
} from "./settings-store";

const original = SETTINGS.monitoring.state.monsterMonitor;
afterEach(() => {
  SETTINGS.monitoring.state.monsterMonitor = original;
});

function expectContent(profile: MonsterDataContent) {
  expect(profile).not.toHaveProperty("overlayPositions");
  expect(profile).not.toHaveProperty("overlaySizes");
  expect(profile.monsterBuffPanels[0]).not.toHaveProperty("position");
  expect(profile.monsterBuffPanels[0]).not.toHaveProperty("scale");
  expect(profile.monsterBuffPanels[0]!.style).not.toHaveProperty("rowWidth");
  expect(profile.rosterPanelStyle).not.toHaveProperty("rowWidth");
  expect(profile.teammateCdPanelStyle.slots.five).not.toHaveProperty("nudge");
  expect(profile.teammateCdPanelStyle.slots.twenty).not.toHaveProperty("nudge");
}

it("keeps geometry out of monster profile slots, mirror edits and duplicates", () => {
  const defaults = createDefaultMonsterMonitorState();
  SETTINGS.monitoring.state.monsterMonitor = {
    ...monsterContent(defaults),
    profiles: defaults.profiles.map((profile) => monsterContent(profile)),
  };
  const state = SETTINGS.monsterMonitor.state;
  const first = state.mirroredProfileId;
  const imported = createDefaultMonsterMonitorProfile("Imported");
  imported.monsterBuffPanels[0]!.style.rowWidth = 480;
  imported.teammateCdPanelStyle.slots.five.nudge.x = 55;
  const second = createMonsterProfile("B", imported);
  switchMonsterProfile(second);
  expectContent(state);
  expect(state).not.toHaveProperty("name");
  expect(state).not.toHaveProperty("id");
  const panels = state.monsterBuffPanels;
  updateMonsterMonitor(() => ({
    rosterPanelStyle: imported.rosterPanelStyle,
    teammateCdPanelStyle: imported.teammateCdPanelStyle,
  }));
  expect(state.monsterBuffPanels).toBe(panels);
  updateMonsterMonitor((mirror) => ({
    monsterBuffPanels: setMonsterBuffEntry(
      mirror.monsterBuffPanels,
      53,
      panels[0]!.id,
      "global",
    ),
  }));
  expectContent(state);
  const copy = createMonsterProfile("Copy", getMonsterProfileSnapshot(second));
  switchMonsterProfile(first);
  replaceMonsterProfileData(second, imported);
  replaceMonsterProfileData(first, imported);
  expectContent(state);
  for (const profile of state.profiles) expectContent(profile);
  const snapshot = getMonsterProfileSnapshot(copy)!;
  expect(snapshot.monsterBuffPanels[0]!.entries).toEqual([
    { buffId: 53, scope: "global" },
  ]);
  const portable = normalizeMonsterProfileStyles(snapshot);
  expect(portable.monsterBuffPanels[0]).toMatchObject({
    position: { x: 40, y: 40 },
    scale: 1,
  });
  expect(portable.teammateCdPanelStyle.slots.five).toMatchObject({
    nudge: { x: 0, y: 0 },
  });
  expectContent(snapshot);
});
