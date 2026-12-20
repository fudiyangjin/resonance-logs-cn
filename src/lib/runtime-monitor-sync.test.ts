import { describe, expect, it } from "vitest";
import {
  buildMonitorRuntimeSnapshot,
  teammateCdClassSkills,
} from "./runtime-monitor-sync";
import { SETTINGS, createDefaultTeammateCdPanelStyle } from "./settings-store";

it("publishes only the team layout for default Alt or a bound custom shortcut", () => {
  const config = SETTINGS.monsterMonitor.state;
  const before = { ...config };
  const shortcuts = { ...SETTINGS.shortcuts.state };
  const snapshot = () => buildMonitorRuntimeSnapshot().teammateCd;
  try {
    const style = createDefaultTeammateCdPanelStyle();
    style.displayMode = "slots";
    style.slots.showSpec = false;
    Object.assign(config, {
      enabled: true,
      overlayVisibility: {
        ...config.overlayVisibility,
        showTeammateCdPanel: true,
      },
      teammateCdSkills: {},
      teammateCdDutySkills: [],
      teammateCdShowFantasies: false,
      teammateCdPanelStyle: style,
    });
    SETTINGS.shortcuts.state.inspectTeammate = "";
    expect(SETTINGS.shortcuts.state.inspectTeammateMode).toBe("alt");
    expect(snapshot()).toEqual({
      enabled: true,
      classes: [],
      showFantasies: false,
    });
    SETTINGS.shortcuts.state.inspectTeammateMode = "shortcut";
    expect(snapshot().enabled).toBe(false);
    SETTINGS.shortcuts.state.inspectTeammate = "ctrl+i";
    expect(snapshot()).toEqual({
      enabled: true,
      classes: [],
      showFantasies: false,
    });
    config.teammateCdPanelStyle.displayMode = "list";
    expect(snapshot().enabled).toBe(false);
    config.teammateCdPanelStyle.displayMode = "slots";
    config.overlayVisibility.showTeammateCdPanel = false;
    expect(snapshot().enabled).toBe(false);
  } finally {
    Object.assign(config, before);
    Object.assign(SETTINGS.shortcuts.state, shortcuts);
  }
});

describe("teammateCdClassSkills", () => {
  it("gives each class the duty skills it can learn, then its class skills", () => {
    // 3313 support, 3021 encyclopedia (every class), 3611 attack.
    const classes = teammateCdClassSkills([3313, 3021, 3611], {
      wind_knight: [1420],
    });
    const byClass = new Map(
      classes.map((entry) => [entry.classId, entry.skillIds]),
    );
    expect(byClass.get(4)).toEqual([3021, 3611, 1420]); // wind knight, attack
    expect(byClass.get(5)).toEqual([3313, 3021]); // verdant oracle, support
    expect(byClass.get(12)).toEqual([3021]); // shield knight, survival
    expect(classes.map((entry) => entry.classId)).toEqual(
      [...byClass.keys()].sort((a, b) => a - b),
    );
  });

  it("leaves out classes with nothing to show", () => {
    expect(teammateCdClassSkills([], { wind_knight: [1420] })).toEqual([
      { classId: 4, skillIds: [1420] },
    ]);
  });
});
