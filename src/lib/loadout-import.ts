import { normalizeBinding } from "$lib/voice/phrase-key";
import { migrateMonsterBuffPanels } from "./monster-buff-panels";
import * as v from "valibot";
import {
  MAX_SKILL_CD_GRID_SIZE,
  MAX_SKILL_CD_REGIONS,
  normalizeSkillCdRegions,
} from "./skill-cd-layout";
import {
  createDefaultCustomPanelGroup,
  createDefaultLiveMeterProfileData,
  createDefaultMonsterMonitorProfile,
  createDefaultOverlayTextStyle,
  createDefaultSkillMonitorProfile,
  createDefaultTeammateCdPanelStyle,
  createDefaultTeammatePanelStyle,
  createReferenceLiveMeterProfileData,
  deepCloneSettings,
  ensureTeammateCdSlotLayout,
  MAX_BUFF_COVERAGE_ENTRIES,
  omitProfileId,
  normalizeHistorySettings,
  parseEntityVoiceConfigKey,
  TEAMMATE_CD_DISPLAY_MODES,
  TEAMMATE_CD_SLOT_KINDS,
  TEAMMATE_CD_SLOT_SIDES,
  TEAMMATE_BUFF_LAYOUT_MODES,
  TEAMMATE_DEAD_ROW_PLACEMENTS,
  type EntityDurationEntry,
  type InlineBuffFormat,
  type MonsterSkillWatchEntry,
  type RosterSkillEntry,
  type LiveMeterProfile,
  type MonsterMonitorProfile,
  type SkillMonitorProfile,
  adoptTeammateDutySkills,
} from "./settings-store";
import { normalizeDpsColumnLabels } from "./column-labels";
import {
  normalizeChallengeWatch,
  type ChallengeWatchState,
} from "./challenge-watch";
import {
  normalizeSkillDamageProfile,
  SKILL_DAMAGE_FONT_DATA_URL,
  SKILL_DAMAGE_FONT_MAX_LENGTH,
  type SkillDamageFont,
  type SkillDamageProfileData,
} from "./skill-damage-settings";
import { ensureEntityDurationEntries } from "./entity-duration-entries";
import { ensureMonsterSkillEntries } from "./monster-skill-entries";
import { ensureRosterSkillEntries } from "./roster-skill-entries";
import { DEFAULT_TEXT_ROW_TRACK } from "./hud-text-row";
import { ensureExcludedDamageMonsterIds } from "./damage-exclusion";
import { entriesFromLegacySkillDurationIds } from "./entity-duration-migration";
import {
  ensureShieldDetailStyle,
  foldGroupBuffPriorities,
} from "./skill-monitor-normalize";
import { migrateLegacyMonsterPanels } from "./monster-panel-migration";
import {
  adoptLegacyFantasyFields,
  type LegacyFantasyFields,
} from "./legacy-fantasy-monster-ids";
import { liftLegacyExportDamageProfile } from "./skill-damage-migration";
import {
  counterRuleDefinitionEntries,
  dropLegacyUserCounterRules,
} from "./user-counter-rules";

export type LoadoutExport = {
  kind: "resonance-logs-loadout";
  version: 2;
  name: string;
  /** Talent branch this loadout is bound to; absent/`null` means unbound. */
  linkedTalentStageCfgId?: number | null;
  skillProfile: Omit<SkillMonitorProfile, "id">;
  monsterProfile: Omit<MonsterMonitorProfile, "id">;
  liveProfile: Omit<LiveMeterProfile, "id">;
  /** Absent in exports and presets that predate the damage HUD. */
  damageProfile?: SkillDamageProfileData;
  /** Fonts the damage profile references by id. */
  damageFonts?: SkillDamageFont[];
};

export type LoadoutParseResult =
  | { success: true; output: LoadoutExport }
  | { success: false; issues: string[] };

const finiteNumberSchema = v.pipe(v.number(), v.finite());
const positiveI32Schema = v.pipe(
  finiteNumberSchema,
  v.check(
    (value) =>
      Number.isSafeInteger(value) && value > 0 && value <= 2_147_483_647,
    "buff id must be a positive 32-bit integer",
  ),
);
/** A buff id: a game buff (positive) or a composite buff (negative). */
const buffIdSchema = v.pipe(
  finiteNumberSchema,
  v.check(
    (value) =>
      Number.isSafeInteger(value) &&
      value !== 0 &&
      value >= -2_147_483_648 &&
      value <= 2_147_483_647,
    "buff id must be a non-zero 32-bit integer",
  ),
);
const numericKeySchema = v.pipe(v.string(), v.regex(/^\d+$/));
/** Record key holding a buff id; negative for composite buffs. */
const buffKeySchema = v.pipe(v.string(), v.regex(/^-?\d+$/));
const numberArraySchema = v.array(finiteNumberSchema);
const stringArraySchema = v.array(v.string());
const stringRecordSchema = v.record(v.string(), v.string());
const numericStringRecordSchema = v.record(numericKeySchema, v.string());

function defaultClone<T>(value: T): () => T {
  return () => deepCloneSettings(value);
}

const pointSchema = v.object({
  x: finiteNumberSchema,
  y: finiteNumberSchema,
});

// Kept optional with defaults (rather than required) because these three
// keys were added after many users' profiles were first created — old
// stores (and exports taken from them) predate this style and don't have
// them. Rejecting those as invalid would make legacy exports permanently
// un-importable, including re-importing a user's own older export.
const overlayTextStyleDefaults = createDefaultOverlayTextStyle();
const overlayTextStyleEntries = {
  textShadowEnabled: v.optional(
    v.boolean(),
    overlayTextStyleDefaults.textShadowEnabled,
  ),
  backgroundEnabled: v.optional(
    v.boolean(),
    overlayTextStyleDefaults.backgroundEnabled,
  ),
  backgroundOpacity: v.optional(
    finiteNumberSchema,
    overlayTextStyleDefaults.backgroundOpacity,
  ),
};

const overlayTextStyleSchema = v.object(overlayTextStyleEntries);

// `followBase` postdates the text panels; a missing flag is written on
// import by `adoptSkillTextStyles` / `adoptMonsterTextStyles`.
const panelTextStyleEntries = {
  ...overlayTextStyleEntries,
  followBase: v.optional(v.boolean()),
};
const panelTextStyleSchema = v.object(panelTextStyleEntries);

// The bar track and the row layout postdate the text panels; a missing field
// keeps the look rows always had (`hud-text-row`).
const textRowTrackEntries = {
  trackColor: v.optional(v.string(), DEFAULT_TEXT_ROW_TRACK.trackColor),
  trackOpacity: v.optional(
    finiteNumberSchema,
    DEFAULT_TEXT_ROW_TRACK.trackOpacity,
  ),
};
const textRowLayoutEntries = {
  rowWidth: v.optional(finiteNumberSchema),
  rowHeight: v.optional(finiteNumberSchema),
  showIcon: v.optional(v.boolean()),
};

const customPanelStyleSchema = v.object({
  gap: finiteNumberSchema,
  columnGap: finiteNumberSchema,
  fontSize: finiteNumberSchema,
  nameColor: v.string(),
  valueColor: v.string(),
  progressColor: v.string(),
  progressOpacity: finiteNumberSchema,
  ...panelTextStyleEntries,
  ...textRowTrackEntries,
  ...textRowLayoutEntries,
});

// The HP column width was `width` before it became the row width; older
// exports and presets have neither (`normalizeRosterPanelStyle`).
const rosterPanelStyleSchema = v.object({
  ...customPanelStyleSchema.entries,
  width: v.optional(finiteNumberSchema),
});

// The dead-teammate fields and `preciseTimer` postdate the teammate style;
// optional for the same reason as the text-style trio above.
const teammatePanelStyleDefaults = createDefaultTeammatePanelStyle();
const teammatePanelStyleSchema = v.object({
  layoutMode: v.optional(
    v.picklist(TEAMMATE_BUFF_LAYOUT_MODES),
    teammatePanelStyleDefaults.layoutMode,
  ),
  gap: finiteNumberSchema,
  columnGap: finiteNumberSchema,
  fontSize: finiteNumberSchema,
  nameColor: v.string(),
  valueColor: v.string(),
  progressColor: v.string(),
  progressOpacity: finiteNumberSchema,
  ...panelTextStyleEntries,
  ...textRowTrackEntries,
  rowHeight: finiteNumberSchema,
  nameColumnWidth: finiteNumberSchema,
  buffColumnWidth: finiteNumberSchema,
  deadNameColor: v.optional(
    v.string(),
    teammatePanelStyleDefaults.deadNameColor,
  ),
  deadRowPlacement: v.optional(
    v.picklist(TEAMMATE_DEAD_ROW_PLACEMENTS),
    teammatePanelStyleDefaults.deadRowPlacement,
  ),
  preciseTimer: v.optional(
    v.boolean(),
    teammatePanelStyleDefaults.preciseTimer,
  ),
});

// Added with team cooldown sharing; older exports have neither field.
const teammateCdPanelStyleDefaults = createDefaultTeammateCdPanelStyle();
const teammateCdSlotDefaults = teammateCdPanelStyleDefaults.slots;
const slotSideSchema = v.picklist(TEAMMATE_CD_SLOT_SIDES);
// Added with the team-panel slot mode; older exports have none of these.
// The grid used to be placed by hand (row pitch, column and block offsets);
// those fields are dropped, it now follows the game window.
const slotNudgeSchema = v.optional(pointSchema, () => ({ x: 0, y: 0 }));
const teammateCdSlotsSchema = v.optional(
  v.pipe(
    v.object({
      detailScalePercent: v.exactOptional(finiteNumberSchema),
      iconSize: finiteNumberSchema,
      iconGap: finiteNumberSchema,
      previewKind: v.optional(
        v.picklist(TEAMMATE_CD_SLOT_KINDS),
        teammateCdSlotDefaults.previewKind,
      ),
      showSpec: v.optional(v.boolean(), teammateCdSlotDefaults.showSpec),
      five: v.object({
        side: slotSideSchema,
        firstIconGap: v.exactOptional(finiteNumberSchema),
        nudge: slotNudgeSchema,
      }),
      twenty: v.object({
        leftSide: slotSideSchema,
        rightSide: slotSideSchema,
        leftFirstIconGap: v.exactOptional(finiteNumberSchema),
        rightFirstIconGap: v.exactOptional(finiteNumberSchema),
        nudge: slotNudgeSchema,
      }),
    }),
    v.transform((layout) => ensureTeammateCdSlotLayout(layout)),
  ),
  defaultClone(teammateCdSlotDefaults),
);
const teammateCdPanelStyleSchema = v.optional(
  v.object({
    displayMode: v.optional(
      v.picklist(TEAMMATE_CD_DISPLAY_MODES),
      teammateCdPanelStyleDefaults.displayMode,
    ),
    slots: teammateCdSlotsSchema,
    iconSize: finiteNumberSchema,
    iconGap: finiteNumberSchema,
    rowGap: finiteNumberSchema,
    nameColumnWidth: finiteNumberSchema,
    fontSize: finiteNumberSchema,
    nameColor: v.string(),
    deadNameColor: v.string(),
    deadRowPlacement: v.picklist(TEAMMATE_DEAD_ROW_PLACEMENTS),
    showClassIcon: v.boolean(),
    ...panelTextStyleEntries,
  }),
  defaultClone(teammateCdPanelStyleDefaults),
);
const teammateCdSkillsSchema = v.optional(
  v.record(v.string(), v.array(positiveI32Schema)),
  () => ({}),
);

const textBuffPanelStyleSchema = v.object({
  displayMode: v.picklist(["modern", "classic"]),
  ...customPanelStyleSchema.entries,
});

const shieldDetailStyleSchema = v.object({
  fontSize: finiteNumberSchema,
  barWidth: finiteNumberSchema,
  gap: finiteNumberSchema,
  showHpBar: v.boolean(),
  showTotalShieldBar: v.boolean(),
  showShieldEntries: v.boolean(),
  hpColor: v.string(),
  shieldColor: v.string(),
  healShieldColor: v.string(),
  ...panelTextStyleEntries,
});

const resourceTextStyleSchema = v.object({
  fontSize: finiteNumberSchema,
  color: v.string(),
});

const voiceLanguageSchema = v.picklist(["zhCn", "enUs", "jaJp"]);

/** A voice pinned on one binding. Http pins name a provider of the
 * exporting machine; importers drop them (`$lib/share/voice.ts`). */
const voiceGenerationSourceSchema = v.variant("mode", [
  v.object({
    mode: v.literal("preset"),
    locale: v.picklist(["zh-CN", "en-US", "ja-JP"]),
  }),
  v.object({ mode: v.literal("http"), providerId: v.string() }),
]);

const voicePhraseBindingSchema = v.pipe(
  v.variant("source", [
    v.object({
      source: v.literal("auto"),
      language: v.optional(voiceLanguageSchema),
      generationSource: v.optional(voiceGenerationSourceSchema),
    }),
    v.object({
      source: v.literal("custom"),
      text: v.string(),
      httpLanguage: v.optional(voiceLanguageSchema),
      language: v.optional(voiceLanguageSchema),
      generationSource: v.optional(voiceGenerationSourceSchema),
    }),
    v.object({ source: v.literal("phrase"), phraseId: v.string() }),
  ]),
  v.transform(normalizeBinding),
);

const voiceEventSchema = v.object({
  enabled: v.boolean(),
  phrase: voicePhraseBindingSchema,
  priority: v.optional(finiteNumberSchema),
});

const voiceTierRangeSchema = v.object({
  fromTier: finiteNumberSchema,
  toTier: finiteNumberSchema,
  phrase: voicePhraseBindingSchema,
});

/** An event that knows a fantasy tier: it may carry per-tier rows. */
const voiceTieredEventSchema = v.object({
  ...voiceEventSchema.entries,
  tierRanges: v.optional(v.array(voiceTierRangeSchema)),
});

const voiceExpiringEventSchema = v.object({
  enabled: v.boolean(),
  phrase: voicePhraseBindingSchema,
  priority: v.optional(finiteNumberSchema),
  secondsBefore: finiteNumberSchema,
  finishBefore: v.optional(v.boolean()),
  countdown: v.optional(v.boolean()),
});

/** A local buff's layer count event; `stacksOf` brings values into range. */
const voiceStacksEventSchema = v.object({
  ...voiceTieredEventSchema.entries,
  minStacks: finiteNumberSchema,
  repeat: v.picklist(["once", "everyLayer"]),
});

const monsterBuffVoiceConfigSchema = v.object({
  gained: v.optional(voiceTieredEventSchema),
  expiring: v.optional(voiceExpiringEventSchema),
  lost: v.optional(voiceTieredEventSchema),
});

const buffVoiceConfigSchema = v.object({
  ...monsterBuffVoiceConfigSchema.entries,
  stacks: v.optional(voiceStacksEventSchema),
});

const counterSlotVoiceConfigSchema = v.object({
  threshold: v.optional(voiceEventSchema),
  expiring: v.optional(voiceExpiringEventSchema),
});

const dbmVoiceConfigSchema = v.object({
  onCast: v.optional(voiceEventSchema),
  expiring: v.optional(voiceExpiringEventSchema),
});

const skillVoiceConfigSchema = v.object({
  cast: v.optional(voiceEventSchema),
  ready: v.optional(voiceEventSchema),
  readyIn: v.optional(voiceExpiringEventSchema),
});

const entityVoiceConfigSchema = v.object({
  appeared: v.optional(voiceEventSchema),
  expiring: v.optional(voiceExpiringEventSchema),
  gone: v.optional(voiceEventSchema),
});

const buffVoiceConfigMapSchema = v.record(buffKeySchema, buffVoiceConfigSchema);
const monsterBuffVoiceConfigMapSchema = v.record(
  buffKeySchema,
  monsterBuffVoiceConfigSchema,
);
const skillVoiceConfigMapSchema = v.record(
  numericKeySchema,
  skillVoiceConfigSchema,
);
/**
 * Entity voice key: canonical `"{monsterId}"` or pre-rekey
 * `"{monsterId}:{scope}"`. Importing re-keys the latter
 * (`createMonsterProfile` → `pruneMonsterVoice`).
 */
const entityVoiceKeySchema = v.pipe(
  v.string(),
  v.check(
    (key) => parseEntityVoiceConfigKey(key) !== null,
    "entity voice key must be a monster id, optionally suffixed :self or :any",
  ),
);
const entityVoiceConfigMapSchema = v.record(
  entityVoiceKeySchema,
  entityVoiceConfigSchema,
);
const counterVoiceConfigMapSchema = v.record(
  numericKeySchema,
  counterSlotVoiceConfigSchema,
);
const presetCounterVoiceConfigMapSchema = v.record(
  numericKeySchema,
  counterVoiceConfigMapSchema,
);
const dbmVoiceConfigMapSchema = v.record(
  numericKeySchema,
  dbmVoiceConfigSchema,
);

const monsterSkillVoiceConfigMapSchema = v.record(
  numericKeySchema,
  v.object({
    onCast: v.optional(
      v.object({
        ...voiceEventSchema.entries,
        castDelaySeconds: v.optional(finiteNumberSchema),
        castCountdown: v.optional(v.boolean()),
      }),
    ),
  }),
);

const rosterSkillVoiceConfigMapSchema = v.record(
  numericKeySchema,
  v.object({
    onCast: v.optional(voiceEventSchema),
    readyIn: v.optional(voiceExpiringEventSchema),
  }),
);

const teammateFantasyVoiceConfigSchema = v.object({
  cast: v.optional(voiceTieredEventSchema),
});

const teammateFantasyVoiceConfigMapSchema = v.record(
  numericKeySchema,
  teammateFantasyVoiceConfigSchema,
);

const buffAlertRuleSchema = v.object({
  thresholdSeconds: finiteNumberSchema,
  highlightColor: v.string(),
  flash: v.boolean(),
  flashIntervalMs: v.optional(finiteNumberSchema),
  applyToProgress: v.optional(v.boolean()),
});
const buffAlertMapSchema = v.record(buffKeySchema, buffAlertRuleSchema);

const panelAttrSchema = v.object({
  attrId: finiteNumberSchema,
  label: v.string(),
  color: v.string(),
  enabled: v.boolean(),
  format: v.picklist(["percent", "integer"]),
});

const buffGroupSchema = v.object({
  id: v.string(),
  name: v.string(),
  buffIds: numberArraySchema,
  /** Retired (schema v12): files from before then carry it; it is folded
   * into the profile's `buffPriorityIds` on import. */
  priorityBuffIds: v.optional(numberArraySchema),
  monitorAll: v.boolean(),
  position: pointSchema,
  iconSize: finiteNumberSchema,
  columns: finiteNumberSchema,
  rows: finiteNumberSchema,
  gap: finiteNumberSchema,
  showName: v.boolean(),
  showTime: v.boolean(),
  showLayer: v.boolean(),
});

const inlineBuffEntrySchema = v.object({
  id: v.string(),
  sourceType: v.picklist(["buff", "counter"]),
  sourceId: finiteNumberSchema,
  counterSlotId: v.optional(finiteNumberSchema),
  hideWhenZero: v.optional(v.boolean()),
  label: v.string(),
  format: v.pipe(
    // `stacks_timer` is accepted from older exports and folded into `timer`.
    v.picklist(["active", "stacks_timer", "timer"]),
    v.transform(
      (format): InlineBuffFormat => (format === "active" ? "active" : "timer"),
    ),
  ),
});

const buffCoverageEntrySchema = v.object({
  id: v.string(),
  buffId: buffIdSchema,
  label: v.string(),
  showInLive: v.optional(v.boolean(), true),
});

const buffCoverageStyleSchema = v.object({
  fontSize: finiteNumberSchema,
  gap: finiteNumberSchema,
  nameColor: v.string(),
  valueColor: v.string(),
  progressColor: v.optional(v.string(), "#34d399"),
  progressOpacity: v.optional(finiteNumberSchema, 0.4),
  showName: v.boolean(),
  showRemaining: v.boolean(),
  showCount: v.boolean(),
  showStateDot: v.boolean(),
  showProgress: v.optional(v.boolean(), true),
  textShadowEnabled: v.boolean(),
  backgroundEnabled: v.boolean(),
  backgroundOpacity: finiteNumberSchema,
  followBase: v.optional(v.boolean()),
});

const skillCdGridSizeSchema = v.pipe(
  finiteNumberSchema,
  v.integer(),
  v.minValue(1),
  v.maxValue(MAX_SKILL_CD_GRID_SIZE),
);
const skillCdCellIndexSchema = v.pipe(
  finiteNumberSchema,
  v.integer(),
  v.minValue(0),
  v.maxValue(MAX_SKILL_CD_GRID_SIZE - 1),
);
const skillCdGridEntries = {
  rows: skillCdGridSizeSchema,
  columns: skillCdGridSizeSchema,
  positions: v.record(
    numericKeySchema,
    v.object({ row: skillCdCellIndexSchema, column: skillCdCellIndexSchema }),
  ),
};
const skillCdRegionSchema = v.object({
  ...skillCdGridEntries,
  id: v.pipe(v.string(), v.trim(), v.minLength(1)),
  name: v.string(),
  position: pointSchema,
  scale: finiteNumberSchema,
  gap: v.optional(finiteNumberSchema),
});

const customPanelGroupSchema = v.object({
  id: v.string(),
  name: v.string(),
  // Groups created before the kind existed are manual ones.
  kind: v.optional(v.picklist(["manual", "seasonCultivateFactor"]), "manual"),
  appearance: v.optional(v.picklist(["text", "ring"]), "text"),
  entries: v.array(inlineBuffEntrySchema),
  hideZeroCounters: v.optional(v.boolean(), false),
  position: pointSchema,
  scale: finiteNumberSchema,
  style: customPanelStyleSchema,
});

/** A stored override: a missing field follows the default, so it stays
 * missing (`ResourceSectionOverride`). */
const resourceSectionLayoutSchema = v.object({
  position: v.optional(pointSchema),
  scale: v.optional(finiteNumberSchema),
  visible: v.optional(v.boolean()),
});

/** Rules from the retired template picker; accepted so older exports still
 * import, then dropped by `dropLegacyUserCounterRules`. */
const legacyUserCounterRuleSchema = v.object({
  ruleId: finiteNumberSchema,
  name: v.string(),
  sourceRefs: stringArraySchema,
  slotRefs: stringArraySchema,
  voice: v.optional(counterVoiceConfigMapSchema),
});

const userCounterRuleSchema = v.union([
  v.object({
    ruleId: v.pipe(v.number(), v.integer(), v.minValue(1)),
    name: v.string(),
    ...counterRuleDefinitionEntries,
    voice: v.optional(counterVoiceConfigMapSchema),
  }),
  legacyUserCounterRuleSchema,
]);

const panelAreaRowSchema = v.object({
  type: v.literal("attr"),
  attrId: finiteNumberSchema,
});

const categorySchema = v.picklist(["food", "alchemy"]);
const categoryPointRecordSchema = v.record(categorySchema, pointSchema);
const categoryNumberRecordSchema = v.record(categorySchema, finiteNumberSchema);

const overlayPositionsSchema = v.object({
  skillCdGroup: pointSchema,
  resourceGroup: pointSchema,
  textBuffPanel: pointSchema,
  specialBuffGroup: pointSchema,
  panelAttrGroup: pointSchema,
  customPanelGroup: pointSchema,
  shieldDetailGroup: pointSchema,
  buffCoverageGroup: v.optional(pointSchema, { x: 360, y: 550 }),
  iconBuffPositions: v.record(buffKeySchema, pointSchema),
  categoryIconPositions: v.optional(categoryPointRecordSchema, {}),
});

const overlaySizesSchema = v.object({
  skillCdGroupScale: finiteNumberSchema,
  resourceGroupScale: finiteNumberSchema,
  textBuffPanelScale: finiteNumberSchema,
  panelAttrGroupScale: finiteNumberSchema,
  customPanelGroupScale: finiteNumberSchema,
  shieldDetailGroupScale: finiteNumberSchema,
  buffCoverageGroupScale: v.optional(finiteNumberSchema, 1),
  panelAttrGap: finiteNumberSchema,
  panelAttrFontSize: finiteNumberSchema,
  panelAttrColumnGap: finiteNumberSchema,
  // Also predates some old exports — same reasoning as
  // `overlayTextStyleEntries` above.
  panelAttrTextStyle: v.optional(
    panelTextStyleSchema,
    defaultClone({ ...overlayTextStyleDefaults, followBase: true }),
  ),
  iconBuffSizes: v.record(buffKeySchema, finiteNumberSchema),
  categoryIconSizes: v.optional(categoryNumberRecordSchema, {}),
});

const overlayVisibilitySchema = v.object({
  showSkillCdGroup: v.boolean(),
  showResourceGroup: v.boolean(),
  showPanelAttrGroup: v.boolean(),
  showCustomPanelGroup: v.boolean(),
  showShieldDetailGroup: v.boolean(),
  showBuffCoverageGroup: v.optional(v.boolean(), false),
});

const defaultSkill = omitProfileId(createDefaultSkillMonitorProfile());
const defaultMonster = omitProfileId(createDefaultMonsterMonitorProfile());

const monsterOverlayPositionsSchema = v.object({
  monsterBuffPanel: pointSchema,
  teammateBuffPanel: pointSchema,
  teammateCdPanel: v.optional(
    pointSchema,
    defaultClone(defaultMonster.overlayPositions.teammateCdPanel),
  ),
  hatePanel: pointSchema,
  fantasyPanel: pointSchema,
  bossDbmPanel: pointSchema,
  stunPanel: pointSchema,
  hpPanel: v.optional(
    pointSchema,
    defaultClone(defaultMonster.overlayPositions.hpPanel),
  ),
  entityDurationPanel: v.optional(
    pointSchema,
    defaultClone(defaultMonster.overlayPositions.entityDurationPanel),
  ),
  monsterSkillPanel: v.optional(
    pointSchema,
    defaultClone(defaultMonster.overlayPositions.monsterSkillPanel),
  ),
  rosterPanel: v.optional(
    pointSchema,
    defaultClone(defaultMonster.overlayPositions.rosterPanel),
  ),
});

const monsterOverlaySizesSchema = v.object({
  monsterBuffPanelScale: finiteNumberSchema,
  teammateBuffPanelScale: finiteNumberSchema,
  teammateCdPanelScale: v.optional(
    finiteNumberSchema,
    defaultMonster.overlaySizes.teammateCdPanelScale,
  ),
  hatePanelScale: finiteNumberSchema,
  fantasyPanelScale: finiteNumberSchema,
  bossDbmPanelScale: finiteNumberSchema,
  stunPanelScale: finiteNumberSchema,
  hpPanelScale: v.optional(
    finiteNumberSchema,
    defaultMonster.overlaySizes.hpPanelScale,
  ),
  entityDurationPanelScale: v.optional(
    finiteNumberSchema,
    defaultMonster.overlaySizes.entityDurationPanelScale,
  ),
  monsterSkillPanelScale: v.optional(
    finiteNumberSchema,
    defaultMonster.overlaySizes.monsterSkillPanelScale,
  ),
  rosterPanelScale: v.optional(
    finiteNumberSchema,
    defaultMonster.overlaySizes.rosterPanelScale,
  ),
});

const monsterOverlayVisibilitySchema = v.object({
  showMonsterBuffPanel: v.boolean(),
  showTeammateBuffPanel: v.boolean(),
  showTeammateCdPanel: v.optional(v.boolean(), false),
  showHatePanel: v.boolean(),
  showFantasyPanel: v.boolean(),
  showBossDbmPanel: v.boolean(),
  showStunPanel: v.boolean(),
  showHpPanel: v.optional(v.boolean(), false),
  showEntityDurationPanel: v.optional(v.boolean(), false),
  showMonsterSkillPanel: v.optional(v.boolean(), false),
  showRosterPanel: v.optional(v.boolean(), false),
});

const monsterRosterOptionsSchema = v.optional(
  v.object({
    normalRows: v.optional(
      finiteNumberSchema,
      defaultMonster.roster.normalRows,
    ),
    hpSortDirection: v.optional(
      v.picklist(["asc", "desc"]),
      defaultMonster.roster.hpSortDirection,
    ),
    tankMode: v.optional(v.boolean(), false),
    notAttackingMeFirst: v.optional(v.boolean(), false),
    showHpValue: v.optional(v.boolean(), false),
    showDistance: v.optional(v.boolean(), false),
  }),
  defaultClone(defaultMonster.roster),
);

const entityDurationEntrySchema = v.object({
  id: v.optional(v.string(), ""),
  monsterId: positiveI32Schema,
  label: v.optional(v.string(), ""),
  durationMs: v.optional(finiteNumberSchema),
  scope: v.optional(v.picklist(["self", "any"]), "self"),
  merge: v.optional(v.boolean()),
  presetKey: v.optional(v.string()),
  hidden: v.optional(v.boolean()),
});

const entityDurationEntriesSchema = v.optional(
  v.pipe(
    v.array(entityDurationEntrySchema),
    v.transform((entries) =>
      ensureEntityDurationEntries(
        entries as readonly Partial<EntityDurationEntry>[],
      ),
    ),
  ),
  () => [],
);

const rosterSkillEntriesSchema = v.optional(
  v.pipe(
    v.array(
      v.object({
        skillId: positiveI32Schema,
        label: v.optional(v.string(), ""),
        cooldownSeconds: v.optional(finiteNumberSchema),
      }),
    ),
    v.transform((entries) =>
      ensureRosterSkillEntries(entries as readonly Partial<RosterSkillEntry>[]),
    ),
  ),
  () => [],
);

const monsterSkillEntriesSchema = v.optional(
  v.pipe(
    v.array(
      v.object({
        skillId: positiveI32Schema,
        label: v.optional(v.string(), ""),
        displayMs: v.optional(finiteNumberSchema),
        countdown: v.optional(v.boolean()),
        hidden: v.optional(v.boolean()),
      }),
    ),
    v.transform((entries) =>
      ensureMonsterSkillEntries(
        entries as readonly Partial<MonsterSkillWatchEntry>[],
      ),
    ),
  ),
  () => [],
);

const skillProfileSchema = v.object({
  name: v.string(),
  enabled: v.optional(v.boolean(), false),
  autoHideInDailyScenes: v.optional(v.boolean(), false),
  selectedClass: v.string(),
  monitoredSkillIds: numberArraySchema,
  skillCdRegions: v.optional(
    v.pipe(
      v.array(skillCdRegionSchema),
      v.minLength(1),
      v.maxLength(MAX_SKILL_CD_REGIONS),
    ),
  ),
  // Legacy single-grid layout; normalized into region 1 after parsing.
  skillCdLayout: v.optional(v.object(skillCdGridEntries)),
  // Legacy (pre-entity-duration) exports; mapped onto the monster profile's
  // entity-duration entries after parsing and then dropped.
  monitoredSkillDurationIds: v.optional(numberArraySchema, () => []),
  monitoredBuffIds: numberArraySchema,
  monitoredBuffCategories: v.optional(
    v.array(categorySchema),
    defaultClone(defaultSkill.monitoredBuffCategories ?? []),
  ),
  monitoredPanelAttrs: v.array(panelAttrSchema),
  buffPriorityIds: numberArraySchema,
  buffAlerts: v.optional(
    buffAlertMapSchema,
    defaultClone(defaultSkill.buffAlerts ?? {}),
  ),
  buffVoiceConfigs: v.optional(
    buffVoiceConfigMapSchema,
    defaultClone(defaultSkill.buffVoiceConfigs ?? {}),
  ),
  skillVoiceConfigs: v.optional(
    skillVoiceConfigMapSchema,
    defaultClone(defaultSkill.skillVoiceConfigs ?? {}),
  ),
  presetCounterVoiceConfigs: v.optional(
    presetCounterVoiceConfigMapSchema,
    defaultClone(defaultSkill.presetCounterVoiceConfigs ?? {}),
  ),
  buffDisplayMode: v.picklist(["individual", "grouped"]),
  buffGroups: v.array(buffGroupSchema),
  individualMonitorAllGroup: v.optional(
    v.nullable(buffGroupSchema),
    defaultSkill.individualMonitorAllGroup ?? null,
  ),
  userCounterRules: v.optional(
    v.array(userCounterRuleSchema),
    defaultClone(defaultSkill.userCounterRules ?? []),
  ),
  customPanelGroups: v.optional(
    v.array(customPanelGroupSchema),
    defaultClone(defaultSkill.customPanelGroups ?? []),
  ),
  resourceSectionLayouts: v.optional(
    v.record(v.string(), resourceSectionLayoutSchema),
    defaultClone(defaultSkill.resourceSectionLayouts ?? {}),
  ),
  factorSlotLabels: v.optional(
    stringRecordSchema,
    defaultClone(defaultSkill.factorSlotLabels ?? {}),
  ),
  inlineBuffEntries: v.optional(
    v.array(inlineBuffEntrySchema),
    defaultClone(defaultSkill.inlineBuffEntries ?? []),
  ),
  panelAreaRowOrder: v.optional(
    v.array(panelAreaRowSchema),
    defaultClone(defaultSkill.panelAreaRowOrder ?? []),
  ),
  buffCoverageEntries: v.optional(
    v.pipe(
      v.array(buffCoverageEntrySchema),
      v.check(
        (entries) => entries.length <= MAX_BUFF_COVERAGE_ENTRIES,
        `buff coverage supports at most ${MAX_BUFF_COVERAGE_ENTRIES} entries`,
      ),
    ),
    defaultClone(defaultSkill.buffCoverageEntries ?? []),
  ),
  buffCoverageStyle: v.optional(
    buffCoverageStyleSchema,
    defaultClone(defaultSkill.buffCoverageStyle!),
  ),
  customPanelStyle: v.optional(
    customPanelStyleSchema,
    defaultClone(createDefaultCustomPanelGroup().style),
  ),
  textBuffPanelStyle: v.optional(
    textBuffPanelStyleSchema,
    defaultClone(defaultSkill.textBuffPanelStyle!),
  ),
  shieldDetailStyle: v.optional(
    shieldDetailStyleSchema,
    defaultClone(ensureShieldDetailStyle({ ...defaultSkill, id: "schema" })),
  ),
  resourceTextStyle: v.optional(resourceTextStyleSchema),
  overlayTextStyle: v.optional(
    overlayTextStyleSchema,
    defaultClone(defaultSkill.overlayTextStyle!),
  ),
  textBuffMaxVisible: finiteNumberSchema,
  overlayPositions: overlayPositionsSchema,
  overlaySizes: overlaySizesSchema,
  overlayVisibility: overlayVisibilitySchema,
});

const teammateColumnSchema = v.pipe(
  v.string(),
  v.regex(/^(?:buff:\d+|category:(?:food|alchemy))$/),
);
const teammateColumnStyleSchema = v.object({
  progressColor: v.optional(v.string()),
  valueColor: v.optional(v.string()),
});

export const monsterBuffPanelSchema = v.object({
  id: v.pipe(v.string(), v.nonEmpty()),
  name: v.string(),
  entries: v.array(
    v.object({
      buffId: positiveI32Schema,
      scope: v.picklist(["self", "global"]),
    }),
  ),
  style: customPanelStyleSchema,
  position: pointSchema,
  scale: v.pipe(finiteNumberSchema, v.gtValue(0)),
});
const monsterProfileSchema = v.object({
  name: v.string(),
  enabled: v.optional(v.boolean(), false),
  autoHideInDailyScenes: v.optional(v.boolean(), false),
  hateListMaxDisplay: finiteNumberSchema,
  monitoredBuffIds: v.optional(numberArraySchema),
  selfAppliedBuffIds: v.optional(numberArraySchema),
  monsterBuffPanels: v.optional(
    v.pipe(
      v.array(monsterBuffPanelSchema),
      v.check((panels) => {
        const ids = new Set<string>();
        const members = new Set<number>();
        for (const panel of panels) {
          if (ids.has(panel.id)) return false;
          ids.add(panel.id);
          for (const { buffId } of panel.entries) {
            if (members.has(buffId)) return false;
            members.add(buffId);
          }
        }
        return true;
      }, "Panel IDs and monitored Buff IDs must be unique"),
    ),
  ),
  selfAppliedMonitorAll: v.boolean(),
  teammateBuffIds: numberArraySchema,
  teammateBuffCategories: v.optional(
    v.array(categorySchema),
    defaultClone(defaultMonster.teammateBuffCategories ?? []),
  ),
  teammateBuffColumnOrder: v.optional(
    v.array(teammateColumnSchema),
    defaultClone(defaultMonster.teammateBuffColumnOrder ?? []),
  ),
  teammateBuffColumnStyles: v.optional(
    v.record(teammateColumnSchema, teammateColumnStyleSchema),
    () => ({}),
  ),
  fantasyWhitelistSkillIds: v.optional(numberArraySchema, () => []),
  fantasyAliases: v.optional(numericStringRecordSchema, () => ({})),
  // Pre-v9 exports named fantasies by their summon's monster id; converted
  // after parsing and then dropped.
  fantasyWhitelistMonsterIds: v.optional(numberArraySchema),
  fantasyMonsterAliases: v.optional(numericStringRecordSchema),
  dbmAliases: numericStringRecordSchema,
  dbmVoiceConfigs: v.optional(
    dbmVoiceConfigMapSchema,
    defaultClone(defaultMonster.dbmVoiceConfigs ?? {}),
  ),
  monsterBuffVoiceConfigs: v.optional(
    monsterBuffVoiceConfigMapSchema,
    defaultClone(defaultMonster.monsterBuffVoiceConfigs ?? {}),
  ),
  entityVoiceConfigs: v.optional(
    entityVoiceConfigMapSchema,
    defaultClone(defaultMonster.entityVoiceConfigs ?? {}),
  ),
  monsterSkillVoiceConfigs: v.optional(
    monsterSkillVoiceConfigMapSchema,
    defaultClone(defaultMonster.monsterSkillVoiceConfigs ?? {}),
  ),
  rosterSkillVoiceConfigs: v.optional(
    rosterSkillVoiceConfigMapSchema,
    defaultClone(defaultMonster.rosterSkillVoiceConfigs ?? {}),
  ),
  teammateFantasyVoiceConfigs: v.optional(
    teammateFantasyVoiceConfigMapSchema,
    defaultClone(defaultMonster.teammateFantasyVoiceConfigs ?? {}),
  ),
  fantasyShowAll: v.boolean(),
  buffPriorityIds: numberArraySchema,
  buffAlerts: buffAlertMapSchema,
  overlayPositions: monsterOverlayPositionsSchema,
  overlaySizes: monsterOverlaySizesSchema,
  overlayVisibility: monsterOverlayVisibilitySchema,
  panelStyle: customPanelStyleSchema,
  teammatePanelStyle: teammatePanelStyleSchema,
  teammateCdSkills: teammateCdSkillsSchema,
  teammateCdDutySkills: v.optional(v.array(positiveI32Schema), () => []),
  teammateCdShowFantasies: v.optional(v.boolean(), false),
  teammateCdPanelStyle: teammateCdPanelStyleSchema,
  hatePanelStyle: customPanelStyleSchema,
  fantasyPanelStyle: customPanelStyleSchema,
  bossDbmPanelStyle: customPanelStyleSchema,
  stunPanelStyle: customPanelStyleSchema,
  hpPanelStyle: v.optional(
    customPanelStyleSchema,
    defaultClone(defaultMonster.hpPanelStyle),
  ),
  entityDurationEntries: entityDurationEntriesSchema,
  entityDurationPanelStyle: v.optional(
    customPanelStyleSchema,
    defaultClone(defaultMonster.entityDurationPanelStyle),
  ),
  entityDurationMonitorAll: v.optional(v.boolean(), false),
  monsterSkillMonitorAll: v.optional(v.boolean(), false),
  monsterSkillEntries: monsterSkillEntriesSchema,
  monsterSkillPanelStyle: v.optional(
    customPanelStyleSchema,
    defaultClone(defaultMonster.monsterSkillPanelStyle),
  ),
  roster: monsterRosterOptionsSchema,
  rosterSkillEntries: rosterSkillEntriesSchema,
  rosterPanelStyle: v.optional(
    rosterPanelStyleSchema,
    defaultClone(defaultMonster.rosterPanelStyle),
  ),
  hudTextStyle: v.optional(overlayTextStyleSchema),
});

const liveGeneralEntries = {
  showYourName: v.optional(
    v.union([v.string(), v.boolean()]),
    "Show Your Name",
  ),
  showOthersName: v.optional(
    v.union([v.string(), v.boolean()]),
    "Show Others' Name",
  ),
  showYourAbilityScore: v.optional(v.boolean(), true),
  showOthersAbilityScore: v.optional(v.boolean(), true),
  showYourSeasonStrength: v.optional(v.boolean(), false),
  showOthersSeasonStrength: v.optional(v.boolean(), false),
  showFantasyCastIcons: v.optional(v.boolean(), false),
  relativeToTopDPSPlayer: v.optional(v.boolean(), true),
  relativeToTopDPSSkill: v.optional(v.boolean(), true),
  relativeToTopHealPlayer: v.optional(v.boolean(), true),
  relativeToTopHealSkill: v.optional(v.boolean(), true),
  relativeToTopTankedPlayer: v.optional(v.boolean(), true),
  relativeToTopTankedSkill: v.optional(v.boolean(), true),
  shortenAbilityScore: v.optional(v.boolean(), true),
  shortenDps: v.optional(v.boolean(), true),
  shortenTps: v.optional(v.boolean(), true),
  abbreviationStyle: v.optional(v.picklist(["western", "cn"]), "western"),
  abbreviatedDecimalPlaces: v.optional(finiteNumberSchema, 1),
  eventUpdateRateMs: v.optional(finiteNumberSchema, 200),
  trainingWindowMs: v.optional(finiteNumberSchema, 183000),
  trainingLockPolicy: v.optional(
    v.picklist(["eliteDummies", "firstMonster"]),
    "eliteDummies",
  ),
  // Invalid ids are dropped rather than rejecting the whole loadout.
  excludedDamageMonsterIds: v.optional(
    v.pipe(
      v.array(v.unknown()),
      v.transform((ids: unknown[]) => ensureExcludedDamageMonsterIds(ids)),
    ),
    [],
  ),
};

const liveGeneralSchema = v.object(liveGeneralEntries);

const liveStatsSchema = v.record(v.string(), v.boolean());

const liveColumnOrderEntrySchema = v.object({
  order: v.array(v.string()),
});

const liveSortingEntrySchema = v.object({
  sortKey: v.string(),
  sortDesc: v.boolean(),
});

// Groups are sanitized entry by entry; an export from before groups carries
// the flat `forbiddenDamageIds` list, which is converted into groups.
const challengeWatchSchema = v.pipe(
  v.looseObject({}),
  v.transform((value): ChallengeWatchState => normalizeChallengeWatch(value)),
);

const customThemeColorsSchema = v.object({
  backgroundMain: v.string(),
  backgroundLive: v.string(),
  foreground: v.string(),
  surface: v.string(),
  surfaceForeground: v.string(),
  primary: v.string(),
  primaryForeground: v.string(),
  secondary: v.string(),
  secondaryForeground: v.string(),
  muted: v.string(),
  mutedForeground: v.string(),
  accent: v.string(),
  accentForeground: v.string(),
  destructive: v.string(),
  destructiveForeground: v.string(),
  border: v.string(),
  input: v.string(),
  tooltipBg: v.string(),
  tooltipBorder: v.string(),
  tooltipFg: v.string(),
  tableTextColor: v.string(),
  tableAbbreviatedColor: v.string(),
});

const liveAppearanceSchema = v.object({
  themeColors: customThemeColorsSchema,
  classColors: stringRecordSchema,
  useClassSpecColors: v.boolean(),
  classSpecColors: stringRecordSchema,
});

const defaultLive = createDefaultLiveMeterProfileData();

const historyGeneralSchema = v.object({
  ...liveGeneralEntries,
  timelineLaneH: v.optional(
    finiteNumberSchema,
    defaultLive.history.general.timelineLaneH,
  ),
  timelineCurveH: v.optional(
    finiteNumberSchema,
    defaultLive.history.general.timelineCurveH,
  ),
  instantDpsWindowSec: v.optional(
    finiteNumberSchema,
    defaultLive.history.general.instantDpsWindowSec,
  ),
});

const historySettingsSchema = v.pipe(
  v.object({
    general: v.optional(
      historyGeneralSchema,
      defaultClone(defaultLive.history.general),
    ),
    dpsPlayers: v.optional(
      liveStatsSchema,
      defaultClone(defaultLive.history.dpsPlayers),
    ),
    dpsSkillBreakdown: v.optional(
      liveStatsSchema,
      defaultClone(defaultLive.history.dpsSkillBreakdown),
    ),
    healPlayers: v.optional(
      liveStatsSchema,
      defaultClone(defaultLive.history.healPlayers),
    ),
    healSkillBreakdown: v.optional(
      liveStatsSchema,
      defaultClone(defaultLive.history.healSkillBreakdown),
    ),
    tankedPlayers: v.optional(
      liveStatsSchema,
      defaultClone(defaultLive.history.tankedPlayers),
    ),
    tankedSkillBreakdown: v.optional(
      liveStatsSchema,
      defaultClone(defaultLive.history.tankedSkillBreakdown),
    ),
  }),
  v.transform((value) => normalizeHistorySettings(value)),
);

const tableColumnLabelsSchema = v.object({
  first: v.optional(v.string(), ""),
  columns: v.optional(stringRecordSchema, {}),
});

const columnLabelGroupSchema = v.object({
  players: v.optional(tableColumnLabelsSchema, {
    first: "",
    columns: {},
  }),
  skills: v.optional(tableColumnLabelsSchema, {
    first: "",
    columns: {},
  }),
});

const dpsColumnLabelsSchema = v.pipe(
  v.object({
    live: v.optional(
      columnLabelGroupSchema,
      defaultClone(defaultLive.columnLabels.live),
    ),
    history: v.optional(
      columnLabelGroupSchema,
      defaultClone(defaultLive.columnLabels.history),
    ),
  }),
  v.transform((value) => normalizeDpsColumnLabels(value)),
);

const liveProfileSchema = v.object({
  name: v.string(),
  general: v.optional(liveGeneralSchema, defaultClone(defaultLive.general)),
  history: v.optional(historySettingsSchema, defaultClone(defaultLive.history)),
  columnLabels: v.optional(
    dpsColumnLabelsSchema,
    defaultClone(defaultLive.columnLabels),
  ),
  dpsPlayers: v.optional(liveStatsSchema, defaultClone(defaultLive.dpsPlayers)),
  dpsSkillBreakdown: v.optional(
    liveStatsSchema,
    defaultClone(defaultLive.dpsSkillBreakdown),
  ),
  healPlayers: v.optional(
    liveStatsSchema,
    defaultClone(defaultLive.healPlayers),
  ),
  healSkillBreakdown: v.optional(
    liveStatsSchema,
    defaultClone(defaultLive.healSkillBreakdown),
  ),
  tankedPlayers: v.optional(
    liveStatsSchema,
    defaultClone(defaultLive.tankedPlayers),
  ),
  tankedSkillBreakdown: v.optional(
    liveStatsSchema,
    defaultClone(defaultLive.tankedSkillBreakdown),
  ),
  deathReplay: v.optional(
    liveStatsSchema,
    defaultClone(defaultLive.deathReplay),
  ),
  tableCustomization: v.optional(
    v.record(v.string(), v.any()),
    defaultClone(defaultLive.tableCustomization),
  ),
  headerCustomization: v.optional(
    v.record(v.string(), v.any()),
    defaultClone(defaultLive.headerCustomization),
  ),
  columnOrder: v.optional(
    v.object({
      dpsPlayers: v.optional(
        liveColumnOrderEntrySchema,
        defaultClone(defaultLive.columnOrder.dpsPlayers),
      ),
      dpsSkills: v.optional(
        liveColumnOrderEntrySchema,
        defaultClone(defaultLive.columnOrder.dpsSkills),
      ),
      healPlayers: v.optional(
        liveColumnOrderEntrySchema,
        defaultClone(defaultLive.columnOrder.healPlayers),
      ),
      healSkills: v.optional(
        liveColumnOrderEntrySchema,
        defaultClone(defaultLive.columnOrder.healSkills),
      ),
      tankedPlayers: v.optional(
        liveColumnOrderEntrySchema,
        defaultClone(defaultLive.columnOrder.tankedPlayers),
      ),
      tankedSkills: v.optional(
        liveColumnOrderEntrySchema,
        defaultClone(defaultLive.columnOrder.tankedSkills),
      ),
      deathReplay: v.optional(
        liveColumnOrderEntrySchema,
        defaultClone(defaultLive.columnOrder.deathReplay),
      ),
    }),
    defaultClone(defaultLive.columnOrder),
  ),
  sorting: v.optional(
    v.object({
      dpsPlayers: v.optional(
        liveSortingEntrySchema,
        defaultClone(defaultLive.sorting.dpsPlayers),
      ),
      dpsSkills: v.optional(
        liveSortingEntrySchema,
        defaultClone(defaultLive.sorting.dpsSkills),
      ),
      healPlayers: v.optional(
        liveSortingEntrySchema,
        defaultClone(defaultLive.sorting.healPlayers),
      ),
      healSkills: v.optional(
        liveSortingEntrySchema,
        defaultClone(defaultLive.sorting.healSkills),
      ),
      tankedPlayers: v.optional(
        liveSortingEntrySchema,
        defaultClone(defaultLive.sorting.tankedPlayers),
      ),
      tankedSkills: v.optional(
        liveSortingEntrySchema,
        defaultClone(defaultLive.sorting.tankedSkills),
      ),
    }),
    defaultClone(defaultLive.sorting),
  ),
  challengeWatch: v.optional(
    challengeWatchSchema,
    defaultClone(defaultLive.challengeWatch),
  ),
  appearance: v.optional(
    liveAppearanceSchema,
    defaultClone(defaultLive.appearance),
  ),
});

// The damage profile is normalized field by field (unknown or out-of-range
// values fall back to defaults), so only its outer shape is checked here.
const damageProfileSchema = v.pipe(
  v.looseObject({ groups: v.optional(v.array(v.looseObject({}))) }),
  v.transform((value): SkillDamageProfileData => {
    const { id: _id, ...data } = normalizeSkillDamageProfile(value);
    void _id;
    return data;
  }),
);

const damageFontSchema = v.object({
  id: v.string(),
  name: v.string(),
  dataUrl: v.pipe(
    v.string(),
    v.maxLength(SKILL_DAMAGE_FONT_MAX_LENGTH),
    v.regex(SKILL_DAMAGE_FONT_DATA_URL),
  ),
});

const currentLoadoutExportSchema = v.object({
  kind: v.literal("resonance-logs-loadout"),
  version: v.literal(2),
  name: v.pipe(v.string(), v.trim(), v.minLength(1)),
  // Optional with a `null` default: exports predate the spec-binding field,
  // and an unbound loadout is the natural reading of a missing key.
  linkedTalentStageCfgId: v.optional(v.nullable(finiteNumberSchema), null),
  skillProfile: skillProfileSchema,
  monsterProfile: monsterProfileSchema,
  // An export without a live profile gets a brand-new one, so it starts
  // from the reference look like any other new profile.
  liveProfile: v.optional(
    liveProfileSchema,
    () =>
      deepCloneSettings({
        ...createReferenceLiveMeterProfileData(),
        name: "",
      }) as Omit<LiveMeterProfile, "id">,
  ),
  damageProfile: v.optional(damageProfileSchema),
  damageFonts: v.optional(v.array(damageFontSchema)),
});

const legacyMonsterProfileSchema = v.pipe(
  v.object({
    ...monsterProfileSchema.entries,
    hateListEnabled: v.optional(v.boolean(), false),
    stunListEnabled: v.optional(v.boolean(), false),
    hpListEnabled: v.optional(v.boolean(), false),
    overlayVisibility: v.object({
      ...monsterOverlayVisibilitySchema.entries,
      showHatePanel: v.optional(v.boolean(), true),
      showStunPanel: v.optional(v.boolean(), false),
    }),
  }),
  v.transform(migrateLegacyMonsterPanels),
);

const loadoutExportSchema = v.variant("version", [
  currentLoadoutExportSchema,
  v.object({
    ...currentLoadoutExportSchema.entries,
    version: v.literal(1),
    monsterProfile: legacyMonsterProfileSchema,
  }),
]);

export function parseLoadoutExport(data: unknown): LoadoutParseResult {
  const result = v.safeParse(
    loadoutExportSchema,
    liftLegacyExportDamageProfile(data),
  );
  if (!result.success) {
    return {
      success: false,
      // Prefix with the dot path (e.g. "skillProfile.overlaySizes...") so
      // failures are actually debuggable instead of a bare "Invalid type".
      issues: result.issues.map((issue) => {
        const path = v.getDotPath(issue);
        return path ? `${path}: ${issue.message}` : issue.message;
      }),
    };
  }
  const output = {
    ...result.output,
    version: 2,
  } as unknown as LegacyAwareLoadoutExport;
  migrateLegacyLoadoutExport(output);
  output.monsterProfile = migrateMonsterBuffPanels(
    output.monsterProfile,
    defaultMonster.panelStyle,
  );
  output.skillProfile.skillCdRegions = normalizeSkillCdRegions(
    output.skillProfile,
  );
  delete output.skillProfile.skillCdLayout;
  return { success: true, output: output as unknown as LoadoutExport };
}

/** Schema fragments shared with the item-level share format (`$lib/share`). */
export {
  buffAlertRuleSchema,
  buffCoverageEntrySchema,
  buffGroupSchema,
  buffIdSchema,
  buffVoiceConfigSchema,
  challengeWatchSchema,
  counterVoiceConfigMapSchema,
  customPanelGroupSchema,
  damageProfileSchema,
  dbmVoiceConfigSchema,
  entityDurationEntrySchema,
  entityVoiceConfigSchema,
  finiteNumberSchema,
  liveProfileSchema,
  monsterBuffVoiceConfigSchema,
  monsterProfileSchema,
  monsterSkillVoiceConfigMapSchema,
  panelAttrSchema,
  pointSchema,
  positiveI32Schema,
  rosterSkillVoiceConfigMapSchema,
  skillCdRegionSchema,
  skillProfileSchema,
  skillVoiceConfigSchema,
  teammateColumnSchema,
  teammateColumnStyleSchema,
  teammateCdSkillsSchema,
  teammateFantasyVoiceConfigSchema,
  userCounterRuleSchema,
  voiceLanguageSchema,
};

type LegacyAwareLoadoutExport = Omit<
  LoadoutExport,
  "skillProfile" | "monsterProfile"
> & {
  skillProfile: Omit<
    LoadoutExport["skillProfile"],
    "monitoredSkillDurationIds"
  > & {
    monitoredSkillDurationIds?: number[];
  };
  monsterProfile: LoadoutExport["monsterProfile"] & LegacyFantasyFields;
};

/**
 * Drops counter rules from the retired template picker (with their panel
 * entries), and maps legacy skill-monitor duration skills (e.g. 1719 镰车)
 * onto the monster profile's entity-duration entries and strips that key.
 */
function migrateLegacyLoadoutExport(output: LegacyAwareLoadoutExport): void {
  adoptLegacyFantasyFields(output.monsterProfile);
  adoptTeammateDutySkills(output.monsterProfile);
  output.skillProfile = dropLegacyUserCounterRules(
    foldGroupBuffPriorities(output.skillProfile),
  );
  const legacyIds = output.skillProfile.monitoredSkillDurationIds;
  delete output.skillProfile.monitoredSkillDurationIds;
  if (!legacyIds?.length) return;
  const existing = ensureEntityDurationEntries(
    output.monsterProfile.entityDurationEntries,
  );
  const added = entriesFromLegacySkillDurationIds(legacyIds, existing);
  if (added.length === 0) return;
  output.monsterProfile.entityDurationEntries = [...existing, ...added];
}
