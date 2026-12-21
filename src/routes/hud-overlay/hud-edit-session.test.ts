import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  SETTINGS,
  createDefaultMonitoringSettingsState,
} from "$lib/settings-store";
import { createLoadout, activeLoadout } from "$lib/loadouts.svelte";
import {
  localLayout,
  patchPanel,
  readPanel,
} from "$lib/hud-layout/layouts.svelte";
import {
  storedLayoutFrame,
  rememberLayoutFrame,
} from "$lib/hud-layout/local-frame";
import {
  beginHudEditSession,
  endHudEditSession,
  revertHudEditSession,
} from "./hud-edit-session";

const state = SETTINGS.monitoring.state;
const original = { ...state };
const originalDevice = SETTINGS.hudDisplayLayout.state.byLoadout;
let a: string, b: string;
beforeEach(() => {
  Object.assign(state, createDefaultMonitoringSettingsState());
  SETTINGS.hudDisplayLayout.state.byLoadout = {};
  a = createLoadout({ name: "A" });
  b = createLoadout({ ...activeLoadout()!, name: "B", activate: false });
});
afterEach(() => {
  endHudEditSession();
  Object.assign(state, original);
  SETTINGS.hudDisplayLayout.state.byLoadout = originalDevice;
});
describe("layout edit session", () => {
  it("restores the entire edit on A without changing B, shared styles or memberships", () => {
    patchPanel("game:buffGroup:g", { position: { x: 1, y: 2 }, iconSize: 42 });
    patchPanel("game:resource:hp", { scale: 1.4 });
    patchPanel("monster:teammateCdSlots:five", { nudge: { x: 2, y: 3 } });
    patchPanel("damage:group", { scale: 1.3 });
    patchPanel("minimap:infoPanel", { width: 270 });
    const initial = JSON.stringify(state.loadouts.layoutsById[a]);
    const owner = activeLoadout()!;
    const skill = state.skillMonitor.profiles.find(
      (s) => s.id === owner.skillProfileId,
    )!;
    beginHudEditSession("display-2");
    for (const id of [
      "game:buffGroup:g",
      "game:resource:hp",
      "damage:group",
      "minimap:infoPanel",
      "monster:teammateCdSlots:five",
    ]) {
      patchPanel(id, {
        position: { x: 9, y: 9 },
        scale: 2,
        width: 345,
        iconSize: 31,
        nudge: { x: 10, y: 11 },
      });
    }
    skill.name = "renamed";
    skill.monitoredSkillIds = [1181];
    patchPanel("minimap:infoPanel", { width: 999 }, b);
    expect(revertHudEditSession()).toBe("display-2");
    expect(JSON.stringify(state.loadouts.layoutsById[a])).toBe(initial);
    expect(readPanel("minimap:infoPanel", b).width).toBe(999);
    expect(skill.name).toBe("renamed");
    expect(skill.monitoredSkillIds).toEqual([1181]);
    patchPanel("game:resource:hp", { scale: 1.7 });
    revertHudEditSession();
    expect(readPanel("game:resource:hp")).toEqual({ scale: 1.4 });
  });
  it("restores only the current loadout's placements and frame, including a null frame", () => {
    const local = localLayout();
    local.multiScreen = true;
    local.placements["minimap:mapPanel"] = { displayId: "right", x: 1, y: 2 };
    beginHudEditSession("display-1");
    local.multiScreen = false;
    local.placements = {};
    const frame = {
      monitorKey: "main",
      width: 1920,
      height: 1080,
      game: { left: 0, top: 0, width: 1920, height: 1080 },
    };
    rememberLayoutFrame(frame);
    rememberLayoutFrame(frame, b);
    revertHudEditSession();
    expect(storedLayoutFrame()).toBeNull();
    expect(localLayout().multiScreen).toBe(true);
    expect(localLayout().placements["minimap:mapPanel"]).toEqual({
      displayId: "right",
      x: 1,
      y: 2,
    });
    expect(storedLayoutFrame(b)).toEqual(frame);
    endHudEditSession();
    expect(revertHudEditSession()).toBeNull();
  });
});
