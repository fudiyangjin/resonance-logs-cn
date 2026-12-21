import { describe, expect, it, vi } from "vitest";
import {
  SETTINGS,
  createDefaultBuffGroup,
  createDefaultLoadoutsState,
  createDefaultLiveMeterProfileData,
  createDefaultMonitoringSettingsState,
  createDefaultMonsterMonitorProfile,
  createDefaultSkillMonitorProfile,
  createReferenceLiveMeterProfileData,
  startAccessibilityStore,
  type BuffGroup,
  type Loadout,
} from "./settings-store";
import {
  CURRENT_MONITORING_SCHEMA_VERSION,
  canAttemptMonitoringRecovery,
  isMonitoringRecoveryAuthority,
  migrateLegacyMonitoringState,
  migrateMonitoringStateIncrementally,
  reconcileMonitoringState,
} from "./settings-migrations";
import { getHudColorScheme } from "./hud-color-schemes";
import { isReplaceableStarterLoadout } from "./starter-loadout";

function defaultLiveProfileData() {
  return createDefaultLiveMeterProfileData();
}

describe("monitoring recovery coordination", () => {
  it("joins concurrent accessibility store starts", async () => {
    const startPromise = Promise.resolve();
    const start = vi
      .spyOn(SETTINGS.accessibility, "start")
      .mockReturnValue(startPromise);

    try {
      const first = startAccessibilityStore();
      const second = startAccessibilityStore();

      expect(first).toBe(startPromise);
      expect(second).toBe(first);
      expect(start).toHaveBeenCalledOnce();
      await first;
    } finally {
      start.mockRestore();
    }
  });

  it("allows only the main window to coordinate recovery", () => {
    expect(isMonitoringRecoveryAuthority("main")).toBe(true);
    expect(isMonitoringRecoveryAuthority("skill-monitor-overlay")).toBe(false);
    expect(isMonitoringRecoveryAuthority("monster-monitor-overlay")).toBe(
      false,
    );
  });

  it("allows at most one automatic recovery attempt per session", () => {
    expect(canAttemptMonitoringRecovery(null)).toBe(true);
    expect(canAttemptMonitoringRecovery("0")).toBe(true);
    expect(canAttemptMonitoringRecovery("1")).toBe(false);
  });
});

describe("monitoring settings reconciliation", () => {
  it("migrates the active mirror and each inactive monster profile independently", () => {
    const state = createDefaultMonitoringSettingsState();
    state.schemaVersion = 13;
    const second = createDefaultMonsterMonitorProfile("second");
    Object.assign(second, { monitoredBuffIds: [], selfAppliedBuffIds: [66] });
    state.monsterMonitor.profiles.push(second);
    Object.assign(state.monsterMonitor, {
      monitoredBuffIds: [55],
      selfAppliedBuffIds: [],
      buffPriorityIds: [77],
    });
    const migrated = reconcileMonitoringState(state);
    expect(migrated.monsterMonitor.monsterBuffPanels[0]!.entries).toEqual([
      { buffId: 55, scope: "global" },
    ]);
    expect(
      migrated.monsterMonitor.profiles.find((p) => p.id === second.id)!
        .monsterBuffPanels[0]!.entries,
    ).toEqual([{ buffId: 66, scope: "self" }]);
    expect(migrated.monsterMonitor.buffPriorityIds).toEqual([77]);
    expect(reconcileMonitoringState(migrated)).toEqual(migrated);
  });
  it("repairs invalid ids and loadout references", () => {
    const state = createDefaultMonitoringSettingsState();
    const duplicate = createDefaultSkillMonitorProfile("Duplicate");
    duplicate.id = state.skillMonitor.profiles[0]!.id;
    state.skillMonitor.profiles.push(duplicate);
    state.loadouts.items = [
      {
        id: "loadout",
        name: "Broken",
        skillProfileId: "missing",
        monsterProfileId: "missing",
        liveProfileId: "missing",
        damageProfileId: "missing",
        starterPlaceholder: false,
        linkedTalentStageCfgId: null,
      },
    ];
    state.loadouts.activeId = "missing";

    const repaired = reconcileMonitoringState(state);
    expect(
      new Set(repaired.skillMonitor.profiles.map((item) => item.id)).size,
    ).toBe(2);
    expect(repaired.loadouts.activeId).toBe("loadout");
    expect(repaired.loadouts.items[0]!.skillProfileId).toBe(
      repaired.skillMonitor.profiles[0]!.id,
    );
    expect(repaired.loadouts.items[0]!.monsterProfileId).toBe(
      repaired.monsterMonitor.profiles[0]!.id,
    );
    expect(repaired.loadouts.items[0]!.damageProfileId).toBe(
      repaired.skillDamage.profiles[0]!.id,
    );
  });

  it("normalizes buff icon overrides during reconciliation", () => {
    const state = createDefaultMonitoringSettingsState();
    state.skillMonitor.buffIconOverrides = {
      "997110": "997110_1a2b3c4d.png",
      "997111": "../escape.png",
      bad: "997111_1a2b3c4d.png",
    };

    const repaired = reconcileMonitoringState(state);
    expect(repaired.skillMonitor.buffIconOverrides).toEqual({
      "997110": "997110_1a2b3c4d.png",
    });
  });

  it("normalizes composites and prunes references to undefined ones", () => {
    const state = createDefaultMonitoringSettingsState();
    state.skillMonitor.buffComposites = [
      { id: -1, name: "Kept", memberIds: [1, 2] },
      { id: 3, name: "Invalid", memberIds: [1, 2] },
    ];
    state.skillMonitor.profiles[0]!.monitoredBuffIds = [-1, -2, 7];

    const repaired = reconcileMonitoringState(state);
    expect(repaired.skillMonitor.buffComposites).toEqual([
      { id: -1, name: "Kept", memberIds: [1, 2] },
    ]);
    expect(repaired.skillMonitor.profiles[0]!.monitoredBuffIds).toEqual([
      -1, 7,
    ]);
  });

  it("defaults missing buff composites for legacy states", () => {
    const state = createDefaultMonitoringSettingsState();
    delete (state.skillMonitor as Partial<typeof state.skillMonitor>)
      .buffComposites;

    const repaired = reconcileMonitoringState(state);
    expect(repaired.skillMonitor.buffComposites).toEqual([]);
  });

  it("defaults missing buff icon overrides for legacy states", () => {
    const state = createDefaultMonitoringSettingsState();
    delete (state.skillMonitor as Partial<typeof state.skillMonitor>)
      .buffIconOverrides;

    const repaired = reconcileMonitoringState(state);
    expect(repaired.skillMonitor.buffIconOverrides).toEqual({});
  });

  it("defaults fantasy cast icons off and preserves an explicit opt-in", () => {
    expect(
      createDefaultLiveMeterProfileData().general.showFantasyCastIcons,
    ).toBe(false);

    const state = createDefaultMonitoringSettingsState();
    const legacy = state.liveMeter.profiles[0]!;
    delete (legacy.general as Partial<typeof legacy.general>)
      .showFantasyCastIcons;

    const enabled = {
      ...createDefaultLiveMeterProfileData(),
      id: "live-enabled",
      name: "Enabled",
    };
    enabled.general.showFantasyCastIcons = true;

    const invalid = {
      ...createDefaultLiveMeterProfileData(),
      id: "live-invalid",
      name: "Invalid",
    };
    (invalid.general as unknown as Record<string, unknown>)[
      "showFantasyCastIcons"
    ] = "true";
    state.liveMeter.profiles = [legacy, enabled, invalid];

    const repaired = reconcileMonitoringState(state);
    expect(
      repaired.liveMeter.profiles.map(
        (profile) => profile.general.showFantasyCastIcons,
      ),
    ).toEqual([false, true, false]);
  });

  it("defaults excluded damage monsters to empty and sanitizes stored ids", () => {
    expect(
      createDefaultLiveMeterProfileData().general.excludedDamageMonsterIds,
    ).toEqual([]);

    const state = createDefaultMonitoringSettingsState();
    const legacy = state.liveMeter.profiles[0]!;
    delete (legacy.general as Partial<typeof legacy.general>)
      .excludedDamageMonsterIds;

    const dirty = {
      ...createDefaultLiveMeterProfileData(),
      id: "live-dirty",
      name: "Dirty",
    };
    (dirty.general as unknown as Record<string, unknown>)[
      "excludedDamageMonsterIds"
    ] = [3_000_090, 0, "115", 3_000_090, 115];

    const invalid = {
      ...createDefaultLiveMeterProfileData(),
      id: "live-invalid",
      name: "Invalid",
    };
    (invalid.general as unknown as Record<string, unknown>)[
      "excludedDamageMonsterIds"
    ] = "3000090";
    state.liveMeter.profiles = [legacy, dirty, invalid];

    const repaired = reconcileMonitoringState(state);
    expect(
      repaired.liveMeter.profiles.map(
        (profile) => profile.general.excludedDamageMonsterIds,
      ),
    ).toEqual([[], [3_000_090, 115], []]);
  });

  it("backfills the overlay text-style toggles onto legacy skill profiles", () => {
    const state = createDefaultMonitoringSettingsState();
    const legacy = state.skillMonitor.profiles[0]! as unknown as Record<
      string,
      unknown
    >;
    const overlaySizes = legacy["overlaySizes"] as Record<string, unknown>;
    delete overlaySizes["panelAttrTextStyle"];

    const repaired = reconcileMonitoringState(state);
    expect(
      repaired.skillMonitor.profiles[0]!.overlaySizes.panelAttrTextStyle,
    ).toMatchObject({ textShadowEnabled: true, backgroundEnabled: false });
  });

  it("defaults spec auto-switch on and loadout spec bindings to null for legacy states", () => {
    const state = createDefaultMonitoringSettingsState();
    state.loadouts.items = [
      {
        id: "loadout",
        name: "Legacy",
        skillProfileId: state.skillMonitor.profiles[0]!.id,
        monsterProfileId: state.monsterMonitor.profiles[0]!.id,
        liveProfileId: state.liveMeter.profiles[0]!.id,
        damageProfileId: state.skillDamage.profiles[0]!.id,
        starterPlaceholder: false,
        linkedTalentStageCfgId: null,
      },
    ];
    state.loadouts.activeId = "loadout";
    // Simulate a store persisted before the spec-linkage fields existed.
    delete (state.loadouts as Partial<typeof state.loadouts>).autoSwitchBySpec;
    delete (state.loadouts.items[0] as Partial<Loadout>).linkedTalentStageCfgId;

    const repaired = reconcileMonitoringState(state);

    expect(repaired.loadouts.autoSwitchBySpec).toBe(true);
    expect(repaired.loadouts.items[0]!.linkedTalentStageCfgId).toBeNull();
  });

  it("materializes the active loadout monster profile into the mirror", () => {
    const state = createDefaultMonitoringSettingsState();
    const first = state.monsterMonitor.profiles[0]!;
    const second = createDefaultMonsterMonitorProfile("Second");
    state.schemaVersion = CURRENT_MONITORING_SCHEMA_VERSION;
    second.overlayVisibility.showHatePanel = true;
    state.monsterMonitor.profiles.push(second);
    state.loadouts.items = [
      {
        id: "loadout",
        name: "Second",
        skillProfileId: state.skillMonitor.profiles[0]!.id,
        monsterProfileId: second.id,
        liveProfileId: state.liveMeter.profiles[0]!.id,
        damageProfileId: state.skillDamage.profiles[0]!.id,
        starterPlaceholder: false,
        linkedTalentStageCfgId: null,
      },
    ];
    state.loadouts.activeId = "loadout";
    state.monsterMonitor.mirroredProfileId = first.id;

    const repaired = reconcileMonitoringState(state);
    expect(repaired.monsterMonitor.mirroredProfileId).toBe(second.id);
    expect(repaired.monsterMonitor.overlayVisibility.showHatePanel).toBe(true);
  });

  it("prunes voice bindings per profile, never across profiles, idempotently", () => {
    const on = { enabled: true, phrase: { source: "auto" as const } };
    const state = createDefaultMonitoringSettingsState();
    state.schemaVersion = CURRENT_MONITORING_SCHEMA_VERSION;
    // Skill bindings form their own list: the cooldown HUD selection
    // neither keeps nor drops them.
    const first = state.skillMonitor.profiles[0]!;
    first.monitoredSkillIds = [1420];
    first.skillVoiceConfigs = { "1420": { cast: on }, "1421": { cast: on } };

    // The mirror holds a DBM binding without its entry; a stored profile
    // holds an entity binding under its pre-rekey key.
    state.monsterMonitor.dbmVoiceConfigs = { "8801": { onCast: on } };
    const stored = createDefaultMonsterMonitorProfile("Stored");
    stored.entityDurationEntries = [
      { id: "e", monsterId: 179901, label: "", scope: "self" },
    ];
    stored.entityVoiceConfigs = { "179901:self": { appeared: on } };
    state.monsterMonitor.profiles.push(stored);

    const repaired = reconcileMonitoringState(state);
    expect(repaired.skillMonitor.profiles[0]!.skillVoiceConfigs).toEqual({
      "1420": { cast: on },
      "1421": { cast: on },
    });
    expect(repaired.monsterMonitor.dbmVoiceConfigs).toEqual({});
    expect(
      repaired.monsterMonitor.profiles.find((p) => p.id === stored.id)!
        .entityVoiceConfigs,
    ).toEqual({ "179901": { appeared: on } });
    expect(reconcileMonitoringState(repaired)).toEqual(repaired);
  });

  it("gives panels a large name-value gap widened their width, once", () => {
    const state = createDefaultMonitoringSettingsState();
    state.schemaVersion = 12;
    const profile = state.skillMonitor.profiles[0]!;
    profile.textBuffPanelStyle = {
      ...profile.textBuffPanelStyle!,
      columnGap: 160,
    };
    state.monsterMonitor.bossDbmPanelStyle = {
      ...state.monsterMonitor.bossDbmPanelStyle,
      columnGap: 200,
    };
    state.monsterMonitor.hatePanelStyle = {
      ...state.monsterMonitor.hatePanelStyle,
      columnGap: 30,
    };
    const repaired = reconcileMonitoringState(state);
    const panels =
      repaired.loadouts.layoutsById[repaired.loadouts.activeId]!.panels;
    expect(panels["game:textBuffPanel"]?.width).toBe(360);
    expect(panels["monster:bossDbmPanel"]?.width).toBe(360);
    expect(panels["monster:hatePanel"]?.width).toBeUndefined();
    for (const style of [
      repaired.skillMonitor.profiles[0]!.textBuffPanelStyle,
      repaired.monsterMonitor.bossDbmPanelStyle,
    ]) {
      expect(style?.columnGap).toBe(12);
      expect(style).not.toHaveProperty("rowWidth");
    }
    expect(reconcileMonitoringState(repaired)).toEqual(repaired);

    // Once on schema thirteen, a wide gap is no longer read as a width.
    repaired.monsterMonitor.hatePanelStyle = {
      ...repaired.monsterMonitor.hatePanelStyle,
      columnGap: 160,
    };
    expect(
      reconcileMonitoringState(repaired).loadouts.layoutsById[
        repaired.loadouts.activeId
      ]?.panels["monster:hatePanel"]?.width,
    ).toBeUndefined();
  });

  it("keeps the shared row styles and the panels following them", () => {
    const state = createDefaultMonitoringSettingsState();
    state.schemaVersion = CURRENT_MONITORING_SCHEMA_VERSION;
    // An install written before the library existed has no field at all.
    delete (state.skillMonitor as Partial<typeof state.skillMonitor>).rowStyles;
    let repaired = reconcileMonitoringState(state);
    expect(repaired.skillMonitor.rowStyles).toEqual([]);

    repaired.skillMonitor.rowStyles = [
      { id: "a", name: "A", fontSize: 20, gap: 3 },
    ];
    const profile = repaired.skillMonitor.profiles[0]!;
    profile.textBuffPanelStyle = {
      ...profile.textBuffPanelStyle!,
      rowStyleId: "a",
    };
    repaired.monsterMonitor.hatePanelStyle = {
      ...repaired.monsterMonitor.hatePanelStyle,
      rowStyleId: "a",
    };
    repaired = reconcileMonitoringState(repaired);
    expect(repaired.skillMonitor.rowStyles).toHaveLength(1);
    expect(
      repaired.skillMonitor.profiles[0]!.textBuffPanelStyle!.rowStyleId,
    ).toBe("a");
    expect(repaired.monsterMonitor.hatePanelStyle.rowStyleId).toBe("a");
    expect(reconcileMonitoringState(repaired)).toEqual(repaired);
  });

  it("drops the skill voice bindings that were silent before schema seven, once and per profile", () => {
    const on = { enabled: true, phrase: { source: "auto" as const } };
    const state = createDefaultMonitoringSettingsState();
    state.schemaVersion = 6;
    // Before schema seven a skill binding only played while its skill was
    // monitored: 1421 was silent in the first profile, and another profile
    // monitoring 1421 must not change that, nor lose its own binding.
    const first = state.skillMonitor.profiles[0]!;
    first.monitoredSkillIds = [1420];
    first.skillVoiceConfigs = { "1420": { cast: on }, "1421": { cast: on } };
    const second = createDefaultSkillMonitorProfile("Second");
    second.monitoredSkillIds = [1421];
    second.skillVoiceConfigs = { "1421": { cast: on } };
    state.skillMonitor.profiles.push(second);

    const migrated = reconcileMonitoringState(state);
    expect(
      migrated.skillMonitor.profiles.map(
        (profile) => profile.skillVoiceConfigs,
      ),
    ).toEqual([{ "1420": { cast: on } }, { "1421": { cast: on } }]);

    // From schema seven on, un-monitoring a skill keeps its binding.
    migrated.skillMonitor.profiles[0]!.monitoredSkillIds = [];
    expect(
      reconcileMonitoringState(migrated).skillMonitor.profiles[0]!
        .skillVoiceConfigs,
    ).toEqual({ "1420": { cast: on } });
  });

  it("keeps DBM voice bindings that had no DBM entry before schema seven by adding the entry", () => {
    const on = { enabled: true, phrase: { source: "auto" as const } };
    const state = createDefaultMonitoringSettingsState();
    state.schemaVersion = 6;
    const stored = createDefaultMonsterMonitorProfile("Stored");
    stored.dbmVoiceConfigs = { "8802": { onCast: on } };
    state.monsterMonitor.profiles.push(stored);
    state.monsterMonitor.dbmAliases = { "8801": "  " };
    state.monsterMonitor.dbmVoiceConfigs = { "8801": { onCast: on } };

    const migrated = reconcileMonitoringState(state);
    expect(Object.keys(migrated.monsterMonitor.dbmAliases)).toEqual(["8801"]);
    expect(migrated.monsterMonitor.dbmAliases["8801"]!.trim()).not.toBe("");
    expect(migrated.monsterMonitor.dbmVoiceConfigs).toEqual({
      "8801": { onCast: on },
    });
    const storedMigrated = migrated.monsterMonitor.profiles.find(
      (profile) => profile.id === stored.id,
    )!;
    expect(Object.keys(storedMigrated.dbmAliases)).toEqual(["8802"]);
    expect(storedMigrated.dbmVoiceConfigs).toEqual({ "8802": { onCast: on } });
  });

  it("names whitelisted fantasies by skill id instead of summon monster id at schema nine", () => {
    const state = createDefaultMonitoringSettingsState();
    state.schemaVersion = 8;
    // 3000010 and 3000011 are two summons of the same fantasy (3946).
    const legacy = {
      fantasyWhitelistMonsterIds: [3000033, 3000011, 3000010],
      fantasyMonsterAliases: { "3000010": "盾", "3000011": "盾2" },
    };
    const stored = Object.assign(
      createDefaultMonsterMonitorProfile("Stored"),
      legacy,
    );
    state.monsterMonitor.profiles.push(stored);
    Object.assign(state.monsterMonitor, legacy);

    const migrated = reconcileMonitoringState(state);
    const storedMigrated = migrated.monsterMonitor.profiles.find(
      (profile) => profile.id === stored.id,
    )!;
    for (const monster of [migrated.monsterMonitor, storedMigrated]) {
      expect(monster.fantasyWhitelistSkillIds).toEqual([3921, 3946]);
      expect(monster.fantasyAliases).toEqual({ "3946": "盾" });
      expect(monster).not.toHaveProperty("fantasyWhitelistMonsterIds");
      expect(monster).not.toHaveProperty("fantasyMonsterAliases");
    }
    // Idempotent once migrated.
    expect(reconcileMonitoringState(migrated).monsterMonitor).toEqual(
      migrated.monsterMonitor,
    );
  });

  it("lets text panels that look like the default follow it at schema ten", () => {
    const state = createDefaultMonitoringSettingsState();
    state.schemaVersion = 9;
    const skill = state.skillMonitor.profiles[0]! as unknown as Record<
      string,
      Record<string, unknown>
    >;
    const dark = {
      textShadowEnabled: false,
      backgroundEnabled: true,
      backgroundOpacity: 0.5,
    };
    // Stored before the flag existed.
    delete skill["textBuffPanelStyle"]!["followBase"];
    skill["shieldDetailStyle"] = { ...skill["shieldDetailStyle"], ...dark };
    delete skill["shieldDetailStyle"]["followBase"];
    const monster = state.monsterMonitor as unknown as Record<
      string,
      Record<string, unknown>
    >;
    delete monster["hudTextStyle"];
    for (const key of ["panelStyle", "hatePanelStyle", "stunPanelStyle"]) {
      monster[key] = { ...monster[key] };
      delete monster[key]!["followBase"];
    }
    monster["stunPanelStyle"] = { ...monster["stunPanelStyle"], ...dark };

    const migrated = reconcileMonitoringState(state);
    const migratedSkill = migrated.skillMonitor.profiles[0]!;
    expect(migratedSkill.textBuffPanelStyle!.followBase).toBe(true);
    expect(migratedSkill.shieldDetailStyle!.followBase).toBe(false);
    expect(migratedSkill.shieldDetailStyle).toMatchObject(dark);
    expect(migrated.monsterMonitor.hudTextStyle).toEqual({
      textShadowEnabled: true,
      backgroundEnabled: false,
      backgroundOpacity: 0.76,
    });
    expect(migrated.monsterMonitor.hatePanelStyle.followBase).toBe(true);
    expect(migrated.monsterMonitor.stunPanelStyle.followBase).toBe(false);
    expect(reconcileMonitoringState(migrated)).toEqual(migrated);
  });

  it("picks duty skills once for every class and drops the grid anchors at schema eleven", () => {
    const state = createDefaultMonitoringSettingsState();
    state.schemaVersion = 10;
    const legacy = {
      teammateCdSkills: {
        verdant_oracle: [3313, 5501],
        wind_knight: [3021, 1420, 3313],
      },
    };
    const stored = Object.assign(
      createDefaultMonsterMonitorProfile("Stored"),
      legacy,
    );
    (stored.overlayPositions as Record<string, unknown>)[
      "teammateCdSlotsFive"
    ] = { x: 240, y: 320 };
    state.monsterMonitor.profiles.push(stored);
    Object.assign(state.monsterMonitor, legacy);

    const migrated = reconcileMonitoringState(state);
    const storedMigrated = migrated.monsterMonitor.profiles.find(
      (profile) => profile.id === stored.id,
    )!;
    for (const monster of [migrated.monsterMonitor, storedMigrated]) {
      expect(monster.teammateCdDutySkills).toEqual([3313, 3021]);
      expect(monster.teammateCdSkills).toEqual({
        verdant_oracle: [5501],
        wind_knight: [1420],
      });
    }
    expect(storedMigrated).not.toHaveProperty("overlayPositions");
    expect(
      migrated.loadouts.layoutsById[migrated.loadouts.activeId]?.panels,
    ).not.toHaveProperty("monster:teammateCdSlotsFive");
    expect(reconcileMonitoringState(migrated)).toEqual(migrated);
  });

  it("keeps one buff priority list and one buff name map at schema twelve", () => {
    const state = createDefaultMonitoringSettingsState();
    state.schemaVersion = 11;
    const profile = state.skillMonitor.profiles[0]!;
    profile.buffPriorityIds = [5, 1];
    profile.buffGroups = [
      {
        ...createDefaultBuffGroup("A", 1),
        id: "a",
        buffIds: [1, 2, 3],
        priorityBuffIds: [3, 1],
      } as BuffGroup,
      {
        ...createDefaultBuffGroup("B", 2),
        id: "b",
        buffIds: [4],
        priorityBuffIds: [4, 3],
      } as BuffGroup,
    ];
    profile.individualMonitorAllGroup = {
      ...createDefaultBuffGroup("", 1),
      monitorAll: true,
      priorityBuffIds: [9],
    } as BuffGroup;
    state.skillMonitor.buffAliases = { "1": "技能侧" };
    Object.assign(state.monsterMonitor, {
      buffAliases: { "1": "怪物侧", "7": "破甲" },
    });

    const migrated = reconcileMonitoringState(state);
    const skill = migrated.skillMonitor.profiles[0]!;
    // The order the HUD sorted by: the profile's picks, then each group's.
    // The catch-all grid's list never reached the HUD.
    expect(skill.buffPriorityIds).toEqual([5, 1, 3, 4]);
    for (const group of skill.buffGroups) {
      expect(group).not.toHaveProperty("priorityBuffIds");
    }
    expect(skill.individualMonitorAllGroup).not.toHaveProperty(
      "priorityBuffIds",
    );
    // A name set on the skill page wins.
    expect(migrated.skillMonitor.buffAliases).toEqual({
      "1": "技能侧",
      "7": "破甲",
    });
    expect(migrated.monsterMonitor).not.toHaveProperty("buffAliases");
    expect(reconcileMonitoringState(migrated)).toEqual(migrated);
  });
});

describe("legacy monitoring migration", () => {
  it("converts pre-id profiles, duration skills, group priorities and monster aliases on a direct upgrade", () => {
    const { skillMonitor, monsterMonitor, loadouts } =
      createDefaultMonitoringSettingsState();
    const skill = skillMonitor.profiles[0]!;
    Reflect.deleteProperty(skill, "id");
    Object.assign(skill, {
      monitoredSkillDurationIds: [1719],
      buffGroups: [
        {
          ...createDefaultBuffGroup(),
          buffIds: [4, 7],
          priorityBuffIds: [7, 4],
        },
      ],
    });
    Object.assign(monsterMonitor, { buffAliases: { "7": "破甲" } });

    const migrated = migrateLegacyMonitoringState(
      {
        skillMonitor: { ...skillMonitor, activeProfileIndex: 0 },
        monsterMonitor,
        loadouts,
      },
      defaultLiveProfileData(),
    );
    const profile = migrated.skillMonitor.profiles[0]!;
    expect(migrated.loadouts.items[0]?.skillProfileId).toBe(profile.id);
    expect(migrated.monsterMonitor.entityDurationEntries).toMatchObject([
      { monsterId: 179903 },
    ]);
    expect(profile).not.toHaveProperty("monitoredSkillDurationIds");
    expect(profile.buffPriorityIds).toEqual([7, 4]);
    expect(profile.buffGroups[0]).not.toHaveProperty("priorityBuffIds");
    expect(migrated.skillMonitor.buffAliases).toEqual({ "7": "破甲" });
    expect(migrated.monsterMonitor).not.toHaveProperty("buffAliases");
    expect(reconcileMonitoringState(migrated)).toEqual(migrated);
  });

  it("creates one loadout per legacy skill profile and preserves active index", () => {
    const base = createDefaultMonitoringSettingsState();
    const second = createDefaultSkillMonitorProfile("Second");
    base.skillMonitor.profiles.push(second);

    const migrated = migrateLegacyMonitoringState(
      {
        skillMonitor: { ...base.skillMonitor, activeProfileIndex: 1 },
        monsterMonitor: base.monsterMonitor,
        loadouts: { ...createDefaultLoadoutsState(), schemaVersion: 0 },
      },
      defaultLiveProfileData(),
    );

    expect(migrated.schemaVersion).toBe(CURRENT_MONITORING_SCHEMA_VERSION);
    expect(migrated.loadouts.items).toHaveLength(2);
    expect(migrated.loadouts.activeId).toBe(migrated.loadouts.items[1]!.id);
    expect(migrated.loadouts.firstRunPromptDismissed).toBe(true);
  });

  it("keeps the first-run prompt for untouched fresh defaults", () => {
    const base = createDefaultMonitoringSettingsState();
    const migrated = migrateLegacyMonitoringState(
      {
        skillMonitor: { ...base.skillMonitor, activeProfileIndex: 0 },
        monsterMonitor: base.monsterMonitor,
        loadouts: { ...createDefaultLoadoutsState(), schemaVersion: 0 },
      },
      defaultLiveProfileData(),
    );

    expect(migrated.loadouts.firstRunPromptDismissed).toBe(false);
    expect(migrated.loadouts.items[0]!.starterPlaceholder).toBe(true);
  });

  it("starts a fresh install on the default HUD colors, still as a starter", () => {
    const base = createDefaultMonitoringSettingsState();
    const migrated = migrateLegacyMonitoringState(
      {
        skillMonitor: { ...base.skillMonitor, activeProfileIndex: 0 },
        monsterMonitor: base.monsterMonitor,
        loadouts: { ...createDefaultLoadoutsState(), schemaVersion: 0 },
      },
      defaultLiveProfileData(),
    );
    const vivid = getHudColorScheme("vivid");
    const skill = migrated.skillMonitor.profiles[0]!;
    const monster = migrated.monsterMonitor.profiles.find(
      (profile) => profile.id === migrated.loadouts.items[0]!.monsterProfileId,
    )!;

    expect(skill.textBuffPanelStyle?.progressColor).toBe(
      vivid.panels.textBuff.progressColor,
    );
    expect(migrated.monsterMonitor.panelStyle.progressColor).toBe(
      vivid.panels.monsterBuff.progressColor,
    );
    expect(monster.entityDurationPanelStyle.progressColor).toBe(
      vivid.panels.entityDuration.progressColor,
    );
    expect(
      isReplaceableStarterLoadout(migrated.loadouts.items[0]!, skill, monster),
    ).toBe(true);
  });

  it("leaves a configured legacy user's white panels white", () => {
    const base = createDefaultMonitoringSettingsState();
    base.skillMonitor.profiles[0]!.monitoredSkillIds = [101];
    const migrated = migrateLegacyMonitoringState(
      {
        skillMonitor: { ...base.skillMonitor, activeProfileIndex: 0 },
        monsterMonitor: base.monsterMonitor,
        loadouts: { ...createDefaultLoadoutsState(), schemaVersion: 0 },
      },
      defaultLiveProfileData(),
    );

    expect(
      migrated.skillMonitor.profiles[0]!.textBuffPanelStyle?.progressColor,
    ).toBe("#ffffff");
    expect(migrated.monsterMonitor.panelStyle.progressColor).toBe("#ffffff");
    const reconciled = reconcileMonitoringState(migrated);
    expect(reconciled.monsterMonitor.panelStyle.nameColor).toBe("#ffffff");
  });

  it.each([
    [
      "monitored skill",
      (base: ReturnType<typeof createDefaultMonitoringSettingsState>) => {
        base.skillMonitor.profiles[0]!.monitoredSkillIds = [101];
      },
    ],
    [
      "custom panel",
      (base: ReturnType<typeof createDefaultMonitoringSettingsState>) => {
        base.skillMonitor.profiles[0]!.customPanelGroups = [
          {
            id: "panel",
            name: "Panel",
            kind: "manual",
            entries: [],
            position: { x: 0, y: 0 },
            scale: 1,
            style: {
              gap: 6,
              columnGap: 12,
              fontSize: 14,
              nameColor: "#fff",
              valueColor: "#fff",
              progressColor: "#fff",
              progressOpacity: 0.4,
              textShadowEnabled: true,
              backgroundEnabled: false,
              backgroundOpacity: 0.76,
              followBase: true,
              trackColor: "#ffffff",
              trackOpacity: 0.16,
            },
          },
        ];
      },
    ],
    [
      "skill voice",
      (base: ReturnType<typeof createDefaultMonitoringSettingsState>) => {
        base.skillMonitor.profiles[0]!.buffVoiceConfigs = {
          "101": { gained: { enabled: true, phrase: { source: "auto" } } },
        };
      },
    ],
    [
      "skill layout",
      (base: ReturnType<typeof createDefaultMonitoringSettingsState>) => {
        base.skillMonitor.profiles[0]!.overlayPositions.skillCdGroup.x = 999;
      },
    ],
    [
      "monster buff mirror",
      (base: ReturnType<typeof createDefaultMonitoringSettingsState>) => {
        Object.assign(base.monsterMonitor, { monitoredBuffIds: [101] });
      },
    ],
    [
      "monster config",
      (base: ReturnType<typeof createDefaultMonitoringSettingsState>) => {
        Object.assign(base.monsterMonitor, { hateListEnabled: true });
        base.monsterMonitor.overlayVisibility.showHatePanel = true;
      },
    ],
  ])("does not mark configured legacy %s as a starter", (_name, mutate) => {
    const base = createDefaultMonitoringSettingsState();
    mutate(base);
    const migrated = migrateLegacyMonitoringState(
      {
        skillMonitor: { ...base.skillMonitor, activeProfileIndex: 0 },
        monsterMonitor: base.monsterMonitor,
        loadouts: { ...createDefaultLoadoutsState(), schemaVersion: 0 },
      },
      defaultLiveProfileData(),
    );

    expect(migrated.loadouts.firstRunPromptDismissed).toBe(true);
    expect(migrated.loadouts.items[0]!.starterPlaceholder).toBe(false);
  });

  it("preserves existing unreferenced profiles during intermediate migration", () => {
    const base = createDefaultMonitoringSettingsState();
    const orphanSkill = createDefaultSkillMonitorProfile("Orphan");
    const orphanMonster = createDefaultMonsterMonitorProfile("Orphan");
    base.skillMonitor.profiles.push(orphanSkill);
    base.monsterMonitor.profiles.push(orphanMonster);
    const firstSkill = base.skillMonitor.profiles[0]!;
    const firstMonster = base.monsterMonitor.profiles[0]!;
    base.loadouts.items = [
      {
        id: "loadout",
        name: "Only",
        skillProfileId: firstSkill.id,
        monsterProfileId: firstMonster.id,
        liveProfileId: base.liveMeter.profiles[0]!.id,
        damageProfileId: base.skillDamage.profiles[0]!.id,
        starterPlaceholder: false,
        linkedTalentStageCfgId: null,
      },
    ];
    base.loadouts.activeId = "loadout";

    const migrated = migrateLegacyMonitoringState(
      {
        skillMonitor: base.skillMonitor,
        monsterMonitor: base.monsterMonitor,
        loadouts: { ...base.loadouts, schemaVersion: 1 },
      },
      defaultLiveProfileData(),
    );

    expect(
      migrated.skillMonitor.profiles.some((item) => item.id === orphanSkill.id),
    ).toBe(true);
    expect(
      migrated.monsterMonitor.profiles.some(
        (item) => item.id === orphanMonster.id,
      ),
    ).toBe(true);
  });

  it("preserves all monster profiles when loadouts have not been created yet", () => {
    const base = createDefaultMonitoringSettingsState();
    const configured = createDefaultMonsterMonitorProfile("Configured");
    configured.dbmAliases = { "101": "Mechanic" };
    base.monsterMonitor.profiles.push(configured);

    const migrated = migrateLegacyMonitoringState(
      {
        skillMonitor: { ...base.skillMonitor, activeProfileIndex: 0 },
        monsterMonitor: base.monsterMonitor,
        loadouts: { ...createDefaultLoadoutsState(), schemaVersion: 0 },
      },
      defaultLiveProfileData(),
    );

    expect(migrated.monsterMonitor.profiles).toHaveLength(2);
    expect(
      migrated.monsterMonitor.profiles.find(
        (profile) => profile.id === configured.id,
      )?.dbmAliases,
    ).toEqual({ "101": "Mechanic" });
    expect(migrated.loadouts.items[0]!.starterPlaceholder).toBe(false);
  });

  it.each([
    [true, true],
    [false, false],
  ])(
    "preserves schema zero global skill flags (%s, %s)",
    (enabled, autoHideInDailyScenes) => {
      const base = createDefaultMonitoringSettingsState();
      const second = createDefaultSkillMonitorProfile("Second");
      base.skillMonitor.profiles.push(second);
      for (const profile of base.skillMonitor.profiles) {
        delete (profile as Partial<typeof profile>).enabled;
        delete (profile as Partial<typeof profile>).autoHideInDailyScenes;
      }

      const migrated = migrateLegacyMonitoringState(
        {
          skillMonitor: {
            ...base.skillMonitor,
            enabled,
            autoHideInDailyScenes,
            activeProfileIndex: 0,
          },
          monsterMonitor: base.monsterMonitor,
          loadouts: { ...createDefaultLoadoutsState(), schemaVersion: 0 },
        },
        defaultLiveProfileData(),
      );

      expect(
        migrated.skillMonitor.profiles.every(
          (profile) => profile.enabled === enabled,
        ),
      ).toBe(true);
      expect(
        migrated.skillMonitor.profiles.every(
          (profile) => profile.autoHideInDailyScenes === autoHideInDailyScenes,
        ),
      ).toBe(true);
    },
  );

  it("seeds the reference look when the legacy live stores are untouched", () => {
    // A fresh install takes this path with default-only legacy stores.
    const base = createDefaultMonitoringSettingsState();
    const migrated = migrateLegacyMonitoringState(
      {
        skillMonitor: { ...base.skillMonitor, activeProfileIndex: 0 },
        monsterMonitor: base.monsterMonitor,
        loadouts: { ...createDefaultLoadoutsState(), schemaVersion: 0 },
      },
      defaultLiveProfileData(),
    );

    const { id, name, ...profile } = migrated.liveMeter.profiles[0]!;
    expect(name).toBe("");
    expect(profile).toEqual(createReferenceLiveMeterProfileData());
    expect(migrated.loadouts.items[0]!.liveProfileId).toBe(id);
  });

  it("seeds schema zero live profiles from the legacy live stores", () => {
    const base = createDefaultMonitoringSettingsState();
    const liveProfileData = defaultLiveProfileData();
    liveProfileData.general.eventUpdateRateMs = 733;
    liveProfileData.tableCustomization.playerRowHeight = 47;
    liveProfileData.headerCustomization.windowPadding = 21;
    liveProfileData.columnOrder.dpsPlayers.order = ["dps", "name"];
    liveProfileData.sorting.dpsPlayers = {
      sortKey: "name",
      sortDesc: false,
    };

    const migrated = migrateLegacyMonitoringState(
      {
        skillMonitor: { ...base.skillMonitor, activeProfileIndex: 0 },
        monsterMonitor: base.monsterMonitor,
        loadouts: { ...createDefaultLoadoutsState(), schemaVersion: 0 },
      },
      liveProfileData,
    );

    const profile = migrated.liveMeter.profiles[0]!;
    expect(profile.general.eventUpdateRateMs).toBe(733);
    expect(profile.tableCustomization.playerRowHeight).toBe(47);
    expect(profile.headerCustomization.windowPadding).toBe(21);
    expect(profile.columnOrder.dpsPlayers.order).toEqual(["dps", "name"]);
    expect(profile.sorting.dpsPlayers).toEqual({
      sortKey: "name",
      sortDesc: false,
    });
    expect(migrated.loadouts.items[0]!.liveProfileId).toBe(profile.id);
  });
});

describe("incremental monitoring migration", () => {
  it("finishes a split-store upgrade stamped v14 by 0.4.0 without overwriting later edits", () => {
    const state = createDefaultMonitoringSettingsState();
    state.schemaVersion = 14;
    const skill = state.skillMonitor.profiles[0]!;
    Object.assign(state.skillMonitor, { activeProfileIndex: 0 });
    Object.assign(skill, { monitoredSkillDurationIds: [1719] });
    Object.assign(skill.overlayVisibility, { showSkillDurationGroup: true });
    state.skillMonitor.buffAliases = { "1": "新名称" };
    Object.assign(state.monsterMonitor, {
      buffAliases: { "1": "旧名称", "7": "破甲" },
    });
    // Both loadouts use the same legacy skill profile. The current monster
    // mirror has newer edits than its slot, the other has a custom timer.
    const active = state.monsterMonitor.profiles[0]!;
    const other = createDefaultMonsterMonitorProfile("Other");
    state.monsterMonitor.profiles.push(other);
    state.monsterMonitor.mirroredProfileId = active.id;
    state.monsterMonitor.entityDurationEntries = [
      { id: "latest", monsterId: 123, label: "latest", scope: "self" },
    ];
    other.entityDurationEntries = [
      { id: "custom", monsterId: 179903, label: "custom", scope: "any" },
    ];
    state.loadouts.activeId = "A";
    state.loadouts.items = [active, other].map((monster, index) => ({
      id: index === 0 ? "A" : "B",
      name: monster.name,
      skillProfileId: skill.id,
      monsterProfileId: monster.id,
      liveProfileId: state.liveMeter.profiles[0]!.id,
      damageProfileId: state.skillDamage.profiles[0]!.id,
      starterPlaceholder: false,
      linkedTalentStageCfgId: null,
    }));

    const next = migrateMonitoringStateIncrementally(
      state,
      defaultLiveProfileData(),
    );
    expect(next.skillMonitor.buffAliases).toEqual({
      "1": "新名称",
      "7": "破甲",
    });
    expect(next.monsterMonitor).not.toHaveProperty("buffAliases");
    expect(next.skillMonitor).not.toHaveProperty("activeProfileIndex");
    expect(next.skillMonitor.profiles[0]).not.toHaveProperty(
      "monitoredSkillDurationIds",
    );
    expect(next.skillMonitor.profiles[0]!.overlayVisibility).not.toHaveProperty(
      "showSkillDurationGroup",
    );
    expect(next.monsterMonitor.entityDurationEntries).toMatchObject([
      { id: "latest", monsterId: 123 },
      { monsterId: 179903, durationMs: 35000 },
    ]);
    expect(next.monsterMonitor.profiles[0]!.entityDurationEntries).toEqual(
      next.monsterMonitor.entityDurationEntries,
    );
    expect(
      next.monsterMonitor.profiles[1]!.entityDurationEntries,
    ).toMatchObject([{ id: "custom", monsterId: 179903 }]);
    expect(reconcileMonitoringState(JSON.parse(JSON.stringify(next)))).toEqual(
      next,
    );
  });

  it("uses the legacy live stores and preserves schema one resources", () => {
    const state = createDefaultMonitoringSettingsState();
    state.schemaVersion = 1;
    const orphanSkill = createDefaultSkillMonitorProfile("Orphan skill");
    const orphanMonster = createDefaultMonsterMonitorProfile("Orphan monster");
    state.skillMonitor.profiles.push(orphanSkill);
    state.monsterMonitor.profiles.push(orphanMonster);
    const originalLoadoutId = "existing-loadout";
    state.loadouts.items = [
      {
        id: originalLoadoutId,
        name: "Existing",
        skillProfileId: state.skillMonitor.profiles[0]!.id,
        monsterProfileId: state.monsterMonitor.profiles[0]!.id,
        liveProfileId: state.liveMeter.profiles[0]!.id,
        damageProfileId: state.skillDamage.profiles[0]!.id,
        starterPlaceholder: false,
        linkedTalentStageCfgId: null,
      },
    ];
    state.loadouts.activeId = originalLoadoutId;
    state.liveMeter.profiles[0]!.general.eventUpdateRateMs = 111;

    const liveProfileData = defaultLiveProfileData();
    liveProfileData.general.eventUpdateRateMs = 922;
    liveProfileData.tableCustomization.skillRowHeight = 38;

    const migrated = migrateMonitoringStateIncrementally(
      state,
      liveProfileData,
    );

    expect(migrated.schemaVersion).toBe(CURRENT_MONITORING_SCHEMA_VERSION);
    expect(migrated.loadouts.activeId).toBe(originalLoadoutId);
    expect(migrated.loadouts.items[0]!.id).toBe(originalLoadoutId);
    expect(
      migrated.skillMonitor.profiles.some(
        (profile) => profile.id === orphanSkill.id,
      ),
    ).toBe(true);
    expect(
      migrated.monsterMonitor.profiles.some(
        (profile) => profile.id === orphanMonster.id,
      ),
    ).toBe(true);
    expect(migrated.liveMeter.profiles[0]!.general.eventUpdateRateMs).toBe(922);
    expect(
      migrated.liveMeter.profiles[0]!.tableCustomization.skillRowHeight,
    ).toBe(38);
    expect(migrated.loadouts.items[0]!.liveProfileId).toBe(
      migrated.liveMeter.profiles[0]!.id,
    );
  });

  it("backfills challengeWatch/appearance onto every schema-two live profile without touching other resources", () => {
    const state = createDefaultMonitoringSettingsState();
    state.schemaVersion = 2;
    // Simulate live profiles persisted before schema 3 introduced these
    // fields — they simply wouldn't be present on disk yet.
    const firstProfile = { ...state.liveMeter.profiles[0]! } as Partial<
      (typeof state.liveMeter.profiles)[0]
    >;
    delete firstProfile.challengeWatch;
    delete firstProfile.appearance;
    const secondProfile = {
      ...createDefaultLiveMeterProfileData(),
      id: "live-b",
      name: "B",
    } as Partial<(typeof state.liveMeter.profiles)[0]>;
    delete secondProfile.challengeWatch;
    delete secondProfile.appearance;
    state.liveMeter.profiles = [
      firstProfile,
      secondProfile,
    ] as typeof state.liveMeter.profiles;

    const liveProfileData = defaultLiveProfileData();
    // The legacy store still held the flat id list of that era.
    liveProfileData.challengeWatch = {
      forbiddenDamageIds: [42],
    } as unknown as typeof liveProfileData.challengeWatch;
    liveProfileData.appearance = {
      ...liveProfileData.appearance,
      themeColors: {
        ...liveProfileData.appearance.themeColors,
        primary: "#123456",
      },
      classColors: {
        ...liveProfileData.appearance.classColors,
        Warrior: "#abcdef",
      },
      useClassSpecColors: true,
      classSpecColors: {
        ...liveProfileData.appearance.classSpecColors,
        Iaido: "#fedcba",
      },
    };

    const migrated = migrateMonitoringStateIncrementally(
      state,
      liveProfileData,
    );

    expect(migrated.schemaVersion).toBe(CURRENT_MONITORING_SCHEMA_VERSION);
    expect(migrated.liveMeter.profiles).toHaveLength(2);
    for (const profile of migrated.liveMeter.profiles) {
      expect(profile.challengeWatch).toEqual({
        groups: [{ id: "legacy", name: "", presetId: null, damageIds: [42] }],
      });
      expect(profile.appearance.themeColors.primary).toBe("#123456");
      expect(profile.appearance.classColors["Warrior"]).toBe("#abcdef");
      expect(profile.appearance.useClassSpecColors).toBe(true);
      expect(profile.appearance.classSpecColors["Iaido"]).toBe("#fedcba");
    }
  });

  it("copies the legacy history snapshot into every schema-three profile", () => {
    const state = createDefaultMonitoringSettingsState();
    state.schemaVersion = 3;
    const firstProfile = { ...state.liveMeter.profiles[0]! } as Partial<
      (typeof state.liveMeter.profiles)[0]
    >;
    delete firstProfile.history;
    delete firstProfile.columnLabels;
    const secondProfile = {
      ...createDefaultLiveMeterProfileData(),
      id: "live-b",
      name: "B",
    };
    secondProfile.history.general.timelineLaneH = 99;
    state.liveMeter.profiles = [
      firstProfile,
      secondProfile,
    ] as typeof state.liveMeter.profiles;

    const liveProfileData = defaultLiveProfileData();
    liveProfileData.history.general.timelineLaneH = 68;
    liveProfileData.history.general.shortenDps = false;
    liveProfileData.history.dpsPlayers.critRate = true;
    liveProfileData.columnLabels.history.players.first = "队员";

    const migrated = migrateMonitoringStateIncrementally(
      state,
      liveProfileData,
    );

    expect(migrated.schemaVersion).toBe(CURRENT_MONITORING_SCHEMA_VERSION);
    for (const profile of migrated.liveMeter.profiles) {
      expect(profile.history.general.timelineLaneH).toBe(68);
      expect(profile.history.general.shortenDps).toBe(false);
      expect(profile.history.dpsPlayers.critRate).toBe(true);
    }
    expect(
      migrated.liveMeter.profiles[0]!.columnLabels.history.players.first,
    ).toBe("队员");
  });

  it("migrates legacy duration skills onto the loadout monster profile at schema five", () => {
    const state = createDefaultMonitoringSettingsState();
    state.schemaVersion = 4;
    const skill = state.skillMonitor.profiles[0]!;
    const monster = state.monsterMonitor.profiles[0]!;
    (
      skill as unknown as { monitoredSkillDurationIds: number[] }
    ).monitoredSkillDurationIds = [1719, 9999];
    state.monsterMonitor.mirroredProfileId = monster.id;
    state.loadouts.items = [
      {
        id: "loadout",
        name: "L",
        skillProfileId: skill.id,
        monsterProfileId: monster.id,
        liveProfileId: state.liveMeter.profiles[0]!.id,
        damageProfileId: state.skillDamage.profiles[0]!.id,
        starterPlaceholder: false,
        linkedTalentStageCfgId: null,
      } as Loadout,
    ];

    const migrated = migrateMonitoringStateIncrementally(
      state,
      defaultLiveProfileData(),
    );

    const slot = migrated.monsterMonitor.profiles.find(
      (profile) => profile.id === monster.id,
    )!;
    expect(slot.entityDurationEntries).toHaveLength(1);
    expect(slot.entityDurationEntries[0]).toMatchObject({
      monsterId: 179903,
      durationMs: 35000,
      scope: "self",
      presetKey: "stormblade_scythe_cart",
    });
    expect(migrated.monsterMonitor.entityDurationEntries).toEqual(
      slot.entityDurationEntries,
    );
    expect(
      (
        migrated.skillMonitor.profiles[0] as unknown as {
          monitoredSkillDurationIds?: number[];
        }
      ).monitoredSkillDurationIds ?? [],
    ).toEqual([]);
    expect(migrated.schemaVersion).toBe(CURRENT_MONITORING_SCHEMA_VERSION);
  });

  it("does not duplicate an existing entity-duration entry during schema five migration", () => {
    const state = createDefaultMonitoringSettingsState();
    state.schemaVersion = 4;
    const skill = state.skillMonitor.profiles[0]!;
    const monster = state.monsterMonitor.profiles[0]!;
    (
      skill as unknown as { monitoredSkillDurationIds: number[] }
    ).monitoredSkillDurationIds = [1719];
    monster.entityDurationEntries = [
      { id: "keep", monsterId: 179903, label: "mine", scope: "any" },
    ];
    state.loadouts.items = [
      {
        id: "loadout",
        name: "L",
        skillProfileId: skill.id,
        monsterProfileId: monster.id,
        liveProfileId: state.liveMeter.profiles[0]!.id,
        damageProfileId: state.skillDamage.profiles[0]!.id,
        starterPlaceholder: false,
        linkedTalentStageCfgId: null,
      } as Loadout,
    ];

    const migrated = migrateMonitoringStateIncrementally(
      state,
      defaultLiveProfileData(),
    );
    const slot = migrated.monsterMonitor.profiles.find(
      (profile) => profile.id === monster.id,
    )!;
    expect(slot.entityDurationEntries).toHaveLength(1);
    expect(slot.entityDurationEntries[0]?.id).toBe("keep");
  });

  it("does not overwrite profile-specific history after schema four", () => {
    const state = createDefaultMonitoringSettingsState();
    state.schemaVersion = 4;
    state.liveMeter.profiles[0]!.history.general.timelineLaneH = 76;
    state.liveMeter.profiles[0]!.columnLabels.live.players.first = "Member";

    const reconciled = reconcileMonitoringState(state);

    expect(
      reconciled.liveMeter.profiles[0]!.history.general.timelineLaneH,
    ).toBe(76);
    expect(
      reconciled.liveMeter.profiles[0]!.columnLabels.live.players.first,
    ).toBe("Member");
  });
});

describe("live header customization backfill", () => {
  it("folds the legacy per-button sizes into the shared button size", () => {
    const state = createDefaultMonitoringSettingsState();
    const originalWindowPadding =
      state.liveMeter.profiles[0]!.headerCustomization.windowPadding;
    const header = {
      ...state.liveMeter.profiles[0]!.headerCustomization,
      resetButtonSize: 14,
      resetButtonPadding: 4,
      settingsButtonSize: 14,
    } as Record<string, unknown>;
    delete header["controlButtonSize"];
    delete header["controlButtonPadding"];
    state.liveMeter.profiles[0]!.headerCustomization =
      header as unknown as (typeof state.liveMeter.profiles)[0]["headerCustomization"];

    const migrated = reconcileMonitoringState(state);
    const merged = migrated.liveMeter.profiles[0]!.headerCustomization;

    expect(merged.controlButtonSize).toBe(14);
    expect(merged.controlButtonPadding).toBe(4);
    expect(merged).not.toHaveProperty("resetButtonSize");
    expect(merged).not.toHaveProperty("settingsButtonSize");
    expect(merged.windowPadding).toBe(originalWindowPadding);
    expect(merged.headerScale).toBe(100);
  });
});
