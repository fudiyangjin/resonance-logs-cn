import { beforeEach, describe, expect, it } from "vitest";
import { buildLoadoutPresets } from "./loadout-presets";
import { createDefaultSkillCdRegion } from "$lib/skill-cd-layout";
import { listWhitePanels } from "$lib/hud-color-schemes";
import { CHALLENGE_PRESETS } from "$lib/challenge-presets";
import classSkillConfigs from "$lib/config/class_skill_configs.json";
import { TALENT_STAGE_SPECS } from "$lib/config/talent-stages";
import {
  CLASS_SPEC_MAP,
  SETTINGS,
  createDefaultMonitoringSettingsState,
  createReferenceLiveMeterProfileData,
  type Loadout,
} from "$lib/settings-store";
import {
  createLoadoutFromPreset,
  importLoadout,
} from "$lib/loadouts.svelte.js";

function resetWithStarterLoadout(): void {
  const state = createDefaultMonitoringSettingsState();
  const skillProfile = state.skillMonitor.profiles[0]!;
  const monsterProfile = state.monsterMonitor.profiles[0]!;
  const liveProfile = state.liveMeter.profiles[0]!;
  const starter: Loadout = {
    id: "loadout_starter",
    name: "Default",
    skillProfileId: skillProfile.id,
    monsterProfileId: monsterProfile.id,
    liveProfileId: liveProfile.id,
    damageProfileId: state.skillDamage.profiles[0]!.id,
    starterPlaceholder: true,
    linkedTalentStageCfgId: null,
  };
  state.loadouts = {
    layoutsById: {},
    activeId: starter.id,
    items: [starter],
    firstRunPromptDismissed: false,
    autoSwitchBySpec: true,
  };
  Object.assign(SETTINGS.monitoring.state, state);
}

describe("built-in loadout presets", () => {
  beforeEach(resetWithStarterLoadout);

  it("exposes the eight built-in class presets", () => {
    const presets = buildLoadoutPresets("zh-CN");
    expect(presets.map((preset) => [preset.id, preset.name])).toEqual([
      ["radiant-shield", "光盾"],
      ["recovery", "防盾"],
      ["block", "格挡"],
      ["earthfort", "岩盾"],
      ["smite", "惩击"],
      ["lifebind", "愈合"],
      ["vanguard", "重装"],
      ["concerto", "协奏"],
    ]);
    for (const preset of presets) {
      expect(preset.subtitle).not.toHaveLength(0);
      expect(preset.iconPath).toMatch(/^\/images\/class_specs\/\w+\.png$/);
      expect(preset.palette).toHaveLength(3);
    }

    const radiantShield = presets[0]!;
    expect(radiantShield).toMatchObject({
      subtitle: "神盾骑士 · 光盾专精",
      iconPath: "/images/class_specs/Shield.png",
    });
    expect(radiantShield.data.skillProfile.selectedClass).toBe("shield_knight");
    expect(radiantShield.data.skillProfile.monitoredBuffIds).toContain(2206011);
    expect(
      radiantShield.data.monsterProfile.monsterBuffPanels[0]!.entries.filter(
        (e) => e.scope === "global",
      ).map((e) => e.buffId),
    ).toContain(501712);
    expect(radiantShield.data.liveProfile.appearance.themeColors.primary).toBe(
      "oklch(0.75 0.09 150)",
    );
    expect(radiantShield.data.liveProfile.history.general.timelineLaneH).toBe(
      44,
    );
    expect(radiantShield.data.liveProfile.columnLabels.live.players.first).toBe(
      "",
    );

    const smite = presets.find((preset) => preset.id === "smite")!;
    expect(smite.data.skillProfile.selectedClass).toBe("verdant_oracle");

    const lifebind = presets.find((preset) => preset.id === "lifebind")!;
    expect(lifebind).toMatchObject({
      subtitle: "森语者 · 愈合专精",
      iconPath: "/images/class_specs/Lifebind.png",
    });
    expect(lifebind.data.linkedTalentStageCfgId).toBe(111);
    expect(lifebind.data.skillProfile.selectedClass).toBe("verdant_oracle");
    expect(lifebind.data.skillProfile.monitoredBuffIds).toContain(2302421);

    const vanguard = presets.find((preset) => preset.id === "vanguard")!;
    expect(vanguard).toMatchObject({
      subtitle: "青岚骑士 · 重装专精",
      iconPath: "/images/class_specs/Vanguard.png",
    });
    expect(vanguard.data.linkedTalentStageCfgId).toBe(107);
    expect(vanguard.data.skillProfile.selectedClass).toBe("wind_knight");
    expect(vanguard.data.skillProfile.monitoredBuffIds).toContain(2302421);
  });

  it("configures every preset for the class of its bound spec", () => {
    for (const preset of buildLoadoutPresets("zh-CN")) {
      const spec = TALENT_STAGE_SPECS[preset.data.linkedTalentStageCfgId ?? 0];
      const className = spec ? CLASS_SPEC_MAP[spec] : undefined;
      expect(className, preset.id).toBeDefined();
      // "Shield Knight" -> "shield_knight", the key class_skill_configs uses.
      const classKey = className!.toLowerCase().replace(/ /g, "_");
      expect(Object.keys(classSkillConfigs), preset.id).toContain(classKey);
      expect(preset.data.skillProfile.selectedClass, preset.id).toBe(classKey);
    }
  });

  it("ships the reference live look on every preset, keeping its challenge watch", () => {
    const { challengeWatch, ...reference } =
      createReferenceLiveMeterProfileData();
    void challengeWatch;
    for (const preset of buildLoadoutPresets("zh-CN")) {
      const {
        challengeWatch: presetChallengeWatch,
        name,
        ...live
      } = preset.data.liveProfile;
      expect(name, preset.id).toBe("");
      expect(live, preset.id).toEqual(reference);
      // The shipped JSON keeps the legacy flat list; import turns it into
      // the built-in N17 preset group.
      expect(presetChallengeWatch.groups, preset.id).toEqual([
        {
          id: "preset:n17-fuyoupao",
          name: "",
          presetId: "n17-fuyoupao",
          damageIds: CHALLENGE_PRESETS[0]!.damageIds,
        },
      ]);
    }
  });

  it("parses every preset into one default skill CD region", () => {
    for (const preset of buildLoadoutPresets("zh-CN")) {
      const skill = preset.data.skillProfile;
      expect(skill.skillCdRegions).toEqual([
        {
          ...createDefaultSkillCdRegion(),
          position: skill.overlayPositions.skillCdGroup,
        },
      ]);
      expect(skill).not.toHaveProperty("skillCdLayout");
    }
  });

  it("tracks attribute-resonance coverage on every preset", () => {
    const coverageBuffIds = [2207261, 2207651, 2110034];
    for (const preset of buildLoadoutPresets("zh-CN")) {
      const profile = preset.data.skillProfile;
      expect(
        profile.buffCoverageEntries?.map((entry) => entry.buffId),
        preset.id,
      ).toEqual(coverageBuffIds);
      expect(profile.overlayVisibility.showBuffCoverageGroup).toBe(true);

      const liveById = new Map(
        profile.buffCoverageEntries?.map((entry) => [
          entry.buffId,
          entry.showInLive,
        ]),
      );
      if (preset.id === "concerto") {
        expect(liveById.get(2207261)).toBe(true);
        expect(liveById.get(2207651)).toBe(true);
      } else {
        expect(liveById.get(2207261)).toBe(false);
        expect(liveById.get(2207651)).toBe(false);
      }
      expect(liveById.get(2110034)).toBe(false);
    }
  });

  it("never ships all-white panel styles in any preset", () => {
    for (const preset of buildLoadoutPresets("zh-CN")) {
      for (const group of preset.data.skillProfile.customPanelGroups ?? []) {
        expect(
          group.style?.nameColor?.toLowerCase(),
          `${preset.id}/${group.id} nameColor`,
        ).not.toBe("#ffffff");
        expect(
          group.style?.progressColor?.toLowerCase(),
          `${preset.id}/${group.id} progressColor`,
        ).not.toBe("#ffffff");
      }
    }
  });

  it("gives every HUD panel of every preset real colors", () => {
    // A panel style missing from a preset is filled with the white defaults
    // on import, so this also catches panels a preset forgot.
    for (const preset of buildLoadoutPresets("zh-CN")) {
      expect(
        listWhitePanels(preset.data.skillProfile, preset.data.monsterProfile),
        preset.id,
      ).toEqual([]);
    }
  });

  it("uses semantic colors instead of the all-white defaults", () => {
    const profile = buildLoadoutPresets("zh-CN")[0]!.data.skillProfile;
    expect(profile.textBuffPanelStyle).toMatchObject({
      nameColor: "#fde68a",
      valueColor: "#f8fafc",
      progressColor: "#67e8f9",
      textShadowEnabled: true,
    });
    expect(profile.shieldDetailStyle).toMatchObject({
      hpColor: "#4ade80",
      shieldColor: "#60a5fa",
      healShieldColor: "#fde68a",
    });

    const groups = new Map(
      profile.customPanelGroups?.map((group) => [group.name, group.style]),
    );
    expect(groups.get("factor")?.progressColor).toBe("#fbbf24");
    expect(groups.get("fantasy_buff_cd")?.progressColor).toBe("#38bdf8");
    expect(groups.get("fantasy_buff")?.progressColor).toBe("#22c55e");

    const monster = buildLoadoutPresets("zh-CN")[0]!.data.monsterProfile;
    expect(monster.panelStyle.progressColor).toBe("#22d3ee");
    expect(monster.teammatePanelStyle.progressColor).toBe("#4ade80");
    expect(monster.hatePanelStyle.progressColor).toBe("#fb7185");
    expect(monster.fantasyPanelStyle.progressColor).toBe("#a78bfa");
  });

  it("materializes independent skill, monster, and live profiles", () => {
    const preset = buildLoadoutPresets("zh-CN")[0]!;
    const firstId = createLoadoutFromPreset(preset);
    const first = SETTINGS.loadouts.state.items.find(
      (item) => item.id === firstId,
    )!;

    expect(SETTINGS.loadouts.state.items).toHaveLength(1);
    expect(SETTINGS.loadouts.state.activeId).toBe(firstId);
    expect(
      SETTINGS.monitoring.state.liveMeter.profiles.find(
        (profile) => profile.id === first.liveProfileId,
      )?.appearance.themeColors.primary,
    ).toBe("oklch(0.75 0.09 150)");

    const importedId = importLoadout(preset.data);
    expect(SETTINGS.loadouts.state.activeId).toBe(firstId);
    expect(importedId).not.toBe(firstId);

    const secondId = createLoadoutFromPreset(preset);
    const second = SETTINGS.loadouts.state.items.find(
      (item) => item.id === secondId,
    )!;
    expect(second.skillProfileId).not.toBe(first.skillProfileId);
    expect(second.monsterProfileId).not.toBe(first.monsterProfileId);
    expect(second.liveProfileId).not.toBe(first.liveProfileId);

    const firstSkill = SETTINGS.skillMonitor.state.profiles.find(
      (profile) => profile.id === first.skillProfileId,
    )!;
    const secondSkill = SETTINGS.skillMonitor.state.profiles.find(
      (profile) => profile.id === second.skillProfileId,
    )!;
    firstSkill.monitoredBuffIds.push(999999);
    expect(secondSkill.monitoredBuffIds).not.toContain(999999);
  });
});
