/**
 * @file A loadout that uses every item kind, for the share tests.
 */
import {
  createDefaultBuffAlertRule,
  createDefaultBuffGroup,
  createDefaultCustomPanelGroup,
  type VoiceEventConfig,
} from "$lib/settings-store";
import { DEFAULT_SKILL_CD_REGION_ID } from "$lib/skill-cd-layout";
import { createSkillDamageGroup } from "$lib/skill-damage-settings";
import { assembleBundle, buildItems, listRefs } from "./bundle";
import { emptyProfileSet, normalizeProfileSet } from "./profile-set";
import type { ProfileSet, ShareBundle } from "./types";

const said = (text: string): VoiceEventConfig => ({
  enabled: true,
  phrase: { source: "custom", text },
});
const auto: VoiceEventConfig = { enabled: true, phrase: { source: "auto" } };

export function richProfileSet(): ProfileSet {
  const set = emptyProfileSet();
  set.name = "Rich";
  const skill = set.skill;
  skill.selectedClass = "wind_knight";
  skill.enabled = true;
  skill.skillCdRegions = [
    {
      id: DEFAULT_SKILL_CD_REGION_ID,
      name: "",
      rows: 2,
      columns: 5,
      positions: { 1001: { row: 0, column: 0 } },
      position: { x: 40, y: 40 },
      scale: 1,
      gap: 2,
    },
    {
      id: "region_b",
      name: "B",
      rows: 1,
      columns: 3,
      positions: { 1002: { row: 0, column: 1 } },
      position: { x: 300, y: 40 },
      scale: 1.2,
      gap: 4,
    },
  ];
  skill.monitoredSkillIds = [1002, 1001];
  skill.skillVoiceConfigs = {
    "1001": { cast: said("放了") },
    "9999": { ready: auto },
  };

  set.globals.composites = [
    {
      id: -101,
      name: "组合",
      memberIds: [2110054, 2110055],
      mode: "mostUrgent",
    },
  ];
  set.globals.buffAliases = { "2110054": "别名" };
  skill.buffDisplayMode = "grouped";
  skill.monitoredBuffIds = [2110054, -101];
  // 3000 was a group priority before the profile kept a single list.
  skill.buffPriorityIds = [-101, 2110054, 3000];
  skill.buffAlerts = {
    "2110054": { ...createDefaultBuffAlertRule(), thresholdSeconds: 3 },
  };
  skill.buffVoiceConfigs = {
    "-101": { gained: said("组合来了") },
    "2110054": {
      expiring: { ...auto, secondsBefore: 3, countdown: true },
      gained: {
        ...said("蒂娜来了"),
        tierRanges: [
          {
            fromTier: 5,
            toTier: 5,
            phrase: { source: "custom", text: "满阶蒂娜" },
          },
        ],
      },
    },
  };
  skill.buffGroups = [
    {
      ...createDefaultBuffGroup("A", 1),
      id: "grp_a",
      buffIds: [2110054, 3000],
    },
    {
      ...createDefaultBuffGroup("B", 2),
      id: "grp_b",
      buffIds: [-101],
    },
  ];
  const [firstAttr, ...restAttrs] = skill.monitoredPanelAttrs;
  skill.monitoredPanelAttrs = [
    { ...firstAttr!, enabled: true, color: "#123456" },
    ...restAttrs,
  ];
  skill.panelAreaRowOrder = [{ type: "attr", attrId: firstAttr!.attrId }];
  skill.userCounterRules = [
    {
      ruleId: 10001,
      name: "计数",
      sources: [
        { damageBySkillKeySelfTarget: { skillKeys: [22140403], increment: 1 } },
      ],
      effectSlots: [
        {
          slotId: 1,
          threshold: 5,
          resetBuffId: 2202671,
          onBuffAdd: "reset",
          onBuffChange: "noOp",
          onBuffRemove: "noOp",
        },
      ],
      voice: { "1": { threshold: auto } },
    },
  ];
  skill.presetCounterVoiceConfigs = {
    "1": { "1": { threshold: said("满了") } },
  };
  // Row layout and a dark track: fields a schema could silently drop.
  const darkRows = {
    rowWidth: 320,
    rowHeight: 28,
    showIcon: true,
    trackColor: "#0f172a",
    trackOpacity: 0.65,
  };
  const panelA = createDefaultCustomPanelGroup("面板", 1);
  skill.customPanelGroups = [
    {
      ...panelA,
      id: "panel_a",
      style: { ...panelA.style, ...darkRows },
      entries: [
        {
          id: "e1",
          sourceType: "buff",
          sourceId: -101,
          label: "组合",
          format: "timer",
        },
        {
          id: "e2",
          sourceType: "counter",
          sourceId: 10001,
          counterSlotId: 1,
          label: "计",
          format: "timer",
        },
      ],
    },
  ];
  skill.buffCoverageEntries = [
    { id: "cov1", buffId: 2110054, label: "覆盖", showInLive: true },
  ];
  skill.factorSlotLabels = { "1": "因子" };
  skill.textBuffPanelStyle = {
    ...panelA.style,
    ...darkRows,
    displayMode: "modern",
  };
  skill.textBuffMaxVisible = 7;
  skill.overlayPositions.iconBuffPositions = { 2110054: { x: 5, y: 6 } };
  skill.resourceSectionLayouts = {
    "bar:15001:15007": { position: { x: 60, y: 900 }, scale: 1.1 },
  };
  skill.individualMonitorAllGroup = {
    ...createDefaultBuffGroup("All", 3),
    id: "grp_all",
    monitorAll: true,
    position: { x: 1500, y: 300 },
  };

  const monster = set.monster;
  monster.enabled = true;
  monster.panelStyle = { ...monster.panelStyle, ...darkRows };
  monster.rosterPanelStyle = {
    ...monster.rosterPanelStyle,
    trackColor: "#0f172a",
    trackOpacity: 0.65,
  };
  monster.teammatePanelStyle = {
    ...monster.teammatePanelStyle,
    trackColor: "#0f172a",
    trackOpacity: 0.65,
  };
  monster.hateListMaxDisplay = 3;
  monster.monsterBuffPanels[0]!.entries = [{ buffId: 500, scope: "global" }];
  monster.monsterBuffPanels.push({
    ...monster.monsterBuffPanels[0]!,
    id: "burst",
    name: "Burst",
    position: { x: 440, y: 220 },
    scale: 1.25,
    entries: [
      { buffId: 501, scope: "global" },
      { buffId: 502, scope: "self" },
    ],
  });
  monster.buffPriorityIds = [501];
  monster.buffAlerts = { "500": createDefaultBuffAlertRule() };
  monster.monsterBuffVoiceConfigs = { "502": { lost: auto } };
  set.globals.buffAliases["500"] = "怪";
  monster.teammateBuffIds = [600];
  monster.teammateBuffCategories = ["food"];
  monster.teammateBuffColumnOrder = ["category:food", "buff:600"];
  monster.teammateBuffColumnStyles = {
    "buff:600": { progressColor: "#ffffff" },
  };
  monster.teammateCdSkills = { wind_knight: [1001, 1002] };
  monster.fantasyWhitelistSkillIds = [3925];
  monster.fantasyAliases = { "3925": "幻" };
  // Voiced but not whitelisted: the voice list is its own.
  monster.teammateFantasyVoiceConfigs = {
    "3921": {
      cast: {
        ...auto,
        tierRanges: [
          {
            fromTier: 0,
            toTier: 4,
            phrase: { source: "custom", text: "低阶" },
          },
        ],
      },
    },
  };
  monster.dbmAliases = { "3310021": "撞球" };
  monster.dbmVoiceConfigs = { "3310021": { onCast: said("撞球") } };
  monster.entityDurationEntries = [
    {
      id: "ent1",
      monsterId: 103501,
      label: "",
      durationMs: 12_000,
      scope: "self",
    },
    { id: "ent2", monsterId: 103502, label: "球", scope: "any", hidden: true },
  ];
  monster.entityVoiceConfigs = { "103501": { appeared: auto } };
  monster.monsterSkillEntries = [
    {
      skillId: 7001,
      label: "",
      displayMs: 3000,
      countdown: true,
      hidden: true,
    },
  ];
  monster.monsterSkillVoiceConfigs = {
    "7001": { onCast: { ...said("躲"), castDelaySeconds: 1 } },
  };
  monster.rosterSkillEntries = [
    { skillId: 7002, label: "R", cooldownSeconds: 20 },
  ];
  monster.rosterSkillVoiceConfigs = {
    "7002": { readyIn: { ...auto, secondsBefore: 3 } },
  };

  set.live.challengeWatch = {
    groups: [{ id: "cg1", name: "禁伤", presetId: null, damageIds: [1, 2] }],
  };
  set.live.appearance.useClassSpecColors =
    !set.live.appearance.useClassSpecColors;

  const damageGroup = createSkillDamageGroup("伤害", 0);
  set.damage.enabled = true;
  set.damage.groups = [
    { ...damageGroup, entries: [{ skillId: 1001, alias: "斩" }] },
  ];
  return normalizeProfileSet(set);
}

/** A set without fields the items do not carry (bundle metadata, legacy). */
export function comparable(set: ProfileSet): unknown {
  const skill = { ...set.skill } as Record<string, unknown>;
  for (const field of [
    "name",
    "inlineBuffEntries",
    "customPanelStyle",
    "skillCdLayout",
  ]) {
    delete skill[field];
  }
  const damage = { ...set.damage } as Record<string, unknown>;
  delete damage["name"];
  return {
    skill,
    monster: set.monster,
    live: set.live,
    damage,
    composites: [...set.globals.composites].sort((a, b) => a.id - b.id),
    buffAliases: set.globals.buffAliases,
  };
}

export function wholeBundle(set: ProfileSet): ShareBundle {
  const { items } = buildItems(set, listRefs(set), new Map(), false);
  return assembleBundle({
    items,
    assets: [],
    fonts: [],
    meta: {
      title: set.name,
      description: "",
      whole: true,
      loadoutName: set.name,
      classKey: set.skill.selectedClass,
      specCfgId: set.linkedTalentStageCfgId,
      frame: null,
    },
    appVersion: "test",
    locale: "zh-CN",
  });
}
