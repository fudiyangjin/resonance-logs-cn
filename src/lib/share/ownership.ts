/**
 * @file Which item kind owns each persisted profile field.
 *
 * Every field must be listed: adding one to a profile type without deciding
 * which item carries it stops compiling, so a new setting can never silently
 * fall out of exports. Singleton kinds (styles, switches, layout) take their
 * field list from these tables.
 */
import type { PortableProfiles } from "./profile-contract";
import type { KindId } from "./types";

/** `meta`: carried by the bundle itself; `legacy`: normalized away. */
export type FieldOwner = KindId | "meta" | "legacy";

/** Format 1 also carries these appearance fields inside layout.skill.
 * Retain that copy for older readers. Only skill.style applies them. */
export const PANEL_ATTR_STYLE_FIELDS = [
  "panelAttrFontSize",
  "panelAttrGap",
  "panelAttrColumnGap",
  "panelAttrTextStyle",
] as const;

export function withLegacyPanelStyle(style: unknown, layout: unknown) {
  if (
    !style ||
    typeof style !== "object" ||
    "overlaySizes" in style ||
    !layout ||
    typeof layout !== "object" ||
    !("overlaySizes" in layout)
  )
    return style;
  const sizes = layout.overlaySizes;
  if (!sizes || typeof sizes !== "object") return style;
  return {
    ...style,
    overlaySizes: Object.fromEntries(
      PANEL_ATTR_STYLE_FIELDS.filter((key) => Object.hasOwn(sizes, key)).map(
        (key) => [key, (sizes as Record<string, unknown>)[key]],
      ),
    ),
  };
}

export const SKILL_FIELD_OWNER = {
  name: "meta",
  selectedClass: "meta",
  enabled: "skill.options",
  autoHideInDailyScenes: "skill.options",
  monitoredSkillIds: "skill.cd",
  skillVoiceConfigs: "skill.cd",
  skillCdRegions: "skill.cdRegion",
  skillCdLayout: "legacy",
  monitoredBuffIds: "buff.monitor",
  buffPriorityIds: "buff.monitor",
  buffAlerts: "buff.monitor",
  buffVoiceConfigs: "buff.monitor",
  buffGroups: "buff.group",
  monitoredBuffCategories: "skill.options",
  buffDisplayMode: "skill.options",
  individualMonitorAllGroup: "skill.options",
  textBuffMaxVisible: "skill.options",
  overlayVisibility: "skill.options",
  monitoredPanelAttrs: "panel.attr",
  panelAreaRowOrder: "panel.attr",
  presetCounterVoiceConfigs: "counter.presetVoice",
  userCounterRules: "counter.user",
  customPanelGroups: "panel.custom",
  inlineBuffEntries: "legacy",
  customPanelStyle: "legacy",
  resourceSectionLayouts: "skill.resources",
  factorSlotLabels: "skill.resources",
  buffCoverageEntries: "buff.coverage",
  buffCoverageStyle: "skill.style",
  textBuffPanelStyle: "skill.style",
  shieldDetailStyle: "skill.style",
  resourceTextStyle: "skill.style",
  overlayTextStyle: "skill.style",
  overlayPositions: "layout.skill",
  overlaySizes: "layout.skill",
} as const satisfies Record<keyof PortableProfiles["skill"], FieldOwner>;

export const MONSTER_FIELD_OWNER = {
  enabled: "monster.options",
  autoHideInDailyScenes: "monster.options",
  hateListMaxDisplay: "monster.options",
  selfAppliedMonitorAll: "monster.buffPanel",
  fantasyShowAll: "monster.options",
  entityDurationMonitorAll: "monster.options",
  monsterSkillMonitorAll: "monster.options",
  teammateCdShowFantasies: "monster.options",
  teammateCdDutySkills: "monster.options",
  roster: "monster.options",
  overlayVisibility: "monster.options",
  monsterBuffPanels: "monster.buffPanel",
  buffPriorityIds: "monster.buff",
  buffAlerts: "monster.buff",
  monsterBuffVoiceConfigs: "monster.buff",
  teammateBuffIds: "teammate.buff",
  teammateBuffCategories: "teammate.buff",
  teammateBuffColumnOrder: "teammate.buff",
  teammateBuffColumnStyles: "teammate.buff",
  teammateCdSkills: "teammate.cd",
  fantasyWhitelistSkillIds: "fantasy.monster",
  fantasyAliases: "fantasy.monster",
  teammateFantasyVoiceConfigs: "fantasy.monster",
  dbmAliases: "dbm.skill",
  dbmVoiceConfigs: "dbm.skill",
  entityDurationEntries: "entity.duration",
  entityVoiceConfigs: "entity.duration",
  monsterSkillEntries: "monster.skill",
  monsterSkillVoiceConfigs: "monster.skill",
  rosterSkillEntries: "roster.skill",
  rosterSkillVoiceConfigs: "roster.skill",
  panelStyle: "monster.style",
  teammatePanelStyle: "monster.style",
  teammateCdPanelStyle: "monster.style",
  hatePanelStyle: "monster.style",
  fantasyPanelStyle: "monster.style",
  bossDbmPanelStyle: "monster.style",
  stunPanelStyle: "monster.style",
  hpPanelStyle: "monster.style",
  entityDurationPanelStyle: "monster.style",
  monsterSkillPanelStyle: "monster.style",
  rosterPanelStyle: "monster.style",
  hudTextStyle: "monster.style",
  overlayPositions: "layout.monster",
  overlaySizes: "layout.monster",
} as const satisfies Record<keyof PortableProfiles["monster"], FieldOwner>;

export const LIVE_FIELD_OWNER = {
  challengeWatch: "challenge.group",
  columnLabels: "dps.columns",
  dpsPlayers: "dps.columns",
  dpsSkillBreakdown: "dps.columns",
  healPlayers: "dps.columns",
  healSkillBreakdown: "dps.columns",
  tankedPlayers: "dps.columns",
  tankedSkillBreakdown: "dps.columns",
  deathReplay: "dps.columns",
  columnOrder: "dps.columns",
  sorting: "dps.columns",
  appearance: "dps.appearance",
  tableCustomization: "dps.appearance",
  headerCustomization: "dps.appearance",
  general: "dps.general",
  history: "dps.general",
} as const satisfies Record<keyof PortableProfiles["live"], FieldOwner>;

export const DAMAGE_FIELD_OWNER = {
  name: "meta",
  enabled: "damage.options",
  autoHideInDailyScenes: "damage.options",
  groups: "damage.group",
} as const satisfies Record<keyof PortableProfiles["damage"], FieldOwner>;

export function fieldsOwnedBy(
  table: Readonly<Record<string, FieldOwner>>,
  owner: KindId,
): string[] {
  return Object.entries(table)
    .filter(([, value]) => value === owner)
    .map(([field]) => field);
}
