import {
  skillContent,
  monsterContent,
  type MonitoringContent,
  type MonsterDataContent,
  type CustomPanelContent,
  type BuffGroupContent,
} from "./profile-content";
import { createDamageStateContent } from "./skill-damage-settings";
/**
 * @file This file contains the settings store for the application.
 * It uses `@tauri-store/svelte` to create persistent stores for user settings.
 */
import {
  createMonsterBuffPanel,
  type MonsterBuffPanel,
} from "./monster-buff-panels";
import trackedCastPresets from "./config/tracked_casts.json";
import dutySkillsRaw from "./config/duty_skills.json";
import { RuneStore } from "@tauri-store/svelte";
import { CLOUD_CALM } from "./voice/generation-source";
import {
  createDefaultSkillCdRegion,
  type SkillCdLayout,
  type SkillCdRegion,
} from "./skill-cd-layout";
import {
  DEFAULT_MINIMAP_MARKER_COLORS,
  normalizeMinimapMarkerSettings,
  type MinimapMarkerColors,
} from "./minimap-marker-settings";
export type { MinimapMarkerColors } from "./minimap-marker-settings";
import type { BuffStackRepeat, CounterSource, VoiceLanguage } from "./bindings";
import { buffCompositeAliases, type BuffComposite } from "./buff-composites";
import type { BuffIconOverrideMap } from "./buff-icons";
import type {
  BuffAliasMap as ConfigBuffAliasMap,
  BuffCategoryKey,
} from "./config/buff-name-table";
import type { AppLocale } from "./i18n/locales";
import {
  createDefaultMonsterRosterOptions,
  DEFAULT_ROSTER_PANEL_WIDTH,
} from "./monster-roster-settings";
import { COLOR_PRESETS } from "./theme-color-presets";
import { createDefaultHistoryViewPrefs } from "./history-view-prefs";
import { isApplyingSavedMigration } from "./hud-layout/persistence";
import type { DeviceLayouts, LoadoutLayout, Panels } from "./hud-layout/model";
import type { HistoryRecordingState } from "./history-recording";
import {
  DEFAULT_TEXT_ROW_TRACK,
  ensureTextRowTrack,
  type RowStyle,
  type RowStyleRef,
  type TextRowLayout,
  type TextRowTrack,
} from "./hud-text-row";
import {
  DEFAULT_HUD_COLOR_SCHEME_ID,
  applySchemeToMonsterStyles,
  applySchemeToSkillStyles,
  getHudColorScheme,
  type MonsterSchemeStyles,
} from "./hud-color-schemes";
import {
  cloneHeaderCustomLayout,
  type HeaderCustomLayout,
} from "./live-header-layout";
import {
  createDefaultDpsColumnLabels,
  type DpsColumnLabels,
} from "./column-labels";
import type { CounterEffectSlotPreset } from "./skill-mappings";
import {
  createDefaultSkillDamageState,
  type SkillDamageFontsState,
  type SkillDamageState,
} from "./skill-damage-settings";
import {
  createDefaultChallengePresetLibrary,
  createDefaultChallengeWatchState,
  type ChallengePresetLibrary,
  type ChallengeWatchState,
} from "./challenge-watch";

export const DEFAULT_STATS = {
  skillId: false,
  totalDmg: true,
  dps: true,
  effectiveTotal: true,
  effectiveDps: true,
  tdps: false,
  bossDmg: true,
  bossDps: true,
  dmgPct: true,
  critRate: true,
  critDmgRate: true,
  luckyRate: false,
  luckyDmgRate: false,
  hits: false,
  hitsPerMinute: false,
  avgDmg: false,
  maxDmg: false,
  minDmg: false,
  property: true,
  damageMode: true,
};

export const DEFAULT_HISTORY_RETENTION_LIMIT = 200;
export const MIN_HISTORY_RETENTION_LIMIT = 1;
export const MAX_HISTORY_RETENTION_LIMIT = 2000;

export function normalizeHistoryRetentionLimit(value: unknown): number {
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= MIN_HISTORY_RETENTION_LIMIT &&
    value <= MAX_HISTORY_RETENTION_LIMIT
    ? value
    : DEFAULT_HISTORY_RETENTION_LIMIT;
}

export const DEFAULT_LIVE_TANKED_PLAYER_STATS = {
  totalDmg: true,
  dps: true,
  dmgPct: true,
  critRate: true,
  critDmgRate: true,
  luckyRate: false,
  luckyDmgRate: false,
  blockRate: false,
  luckyBlockRate: false,
  hits: false,
  hitsPerMinute: false,
};

export const DEFAULT_LIVE_TANKED_SKILL_STATS = {
  skillId: false,
  ...DEFAULT_LIVE_TANKED_PLAYER_STATS,
  avgDmg: false,
  maxDmg: false,
  minDmg: false,
  property: true,
  damageMode: true,
};

export const DEFAULT_HISTORY_STATS = {
  skillId: false,
  totalDmg: true,
  dps: true,
  effectiveTotal: true,
  effectiveDps: true,
  tdps: false,
  bossDmg: true,
  bossDps: true,
  dmgPct: true,
  critRate: false,
  critDmgRate: false,
  luckyRate: false,
  luckyDmgRate: false,
  hits: false,
  hitsPerMinute: false,
  avgDmg: false,
  maxDmg: false,
  minDmg: false,
  property: true,
  damageMode: true,
};

export const DEFAULT_HISTORY_TANKED_STATS = {
  damageTaken: true,
  tankedPS: true,
  tankedPct: true,
  critTakenRate: false,
  critDmgRate: false,
  luckyRate: false,
  luckyDmgRate: false,
  blockRate: false,
  luckyBlockRate: false,
  hitsTaken: false,
  hitsPerMinute: false,
};

export const DEFAULT_HISTORY_TANKED_SKILL_STATS = {
  skillId: false,
  totalDmg: true,
  dps: true,
  dmgPct: true,
  critRate: false,
  critDmgRate: false,
  luckyRate: false,
  luckyDmgRate: false,
  blockRate: false,
  luckyBlockRate: false,
  hits: false,
  hitsPerMinute: false,
  avgDmg: false,
  maxDmg: false,
  minDmg: false,
  property: true,
  damageMode: true,
};

export const DEFAULT_HISTORY_HEAL_STATS = {
  healDealt: true,
  hps: true,
  effectiveHeal: true,
  ehps: true,
  healPct: true,
  critHealRate: false,
  critDmgRate: false,
  luckyRate: false,
  luckyDmgRate: false,
  hitsHeal: false,
  hitsPerMinute: false,
  avgDmg: false,
  maxDmg: false,
  minDmg: false,
};

// Default column order for live tables (keys from column-data.ts)
export const DEFAULT_DPS_PLAYER_COLUMN_ORDER = [
  "totalDmg",
  "dps",
  "effectiveTotal",
  "effectiveDps",
  "tdps",
  "bossDmg",
  "bossDps",
  "dmgPct",
  "critRate",
  "critDmgRate",
  "luckyRate",
  "luckyDmgRate",
  "hits",
  "hitsPerMinute",
];
export const DEFAULT_DPS_SKILL_COLUMN_ORDER = [
  "skillId",
  "totalDmg",
  "dps",
  "effectiveTotal",
  "effectiveDps",
  "dmgPct",
  "critRate",
  "critDmgRate",
  "luckyRate",
  "luckyDmgRate",
  "hits",
  "hitsPerMinute",
  "avgDmg",
  "maxDmg",
  "minDmg",
];
export const DEFAULT_HEAL_PLAYER_COLUMN_ORDER = [
  "totalDmg",
  "dps",
  "effectiveTotal",
  "effectiveDps",
  "dmgPct",
  "critRate",
  "critDmgRate",
  "luckyRate",
  "luckyDmgRate",
  "hits",
  "hitsPerMinute",
];
export const DEFAULT_HEAL_SKILL_COLUMN_ORDER = [
  "skillId",
  "totalDmg",
  "dps",
  "effectiveTotal",
  "effectiveDps",
  "dmgPct",
  "critRate",
  "critDmgRate",
  "luckyRate",
  "luckyDmgRate",
  "hits",
  "hitsPerMinute",
  "avgDmg",
  "maxDmg",
  "minDmg",
];
export const DEFAULT_TANKED_PLAYER_COLUMN_ORDER = [
  "totalDmg",
  "dps",
  "effectiveTotal",
  "effectiveDps",
  "dmgPct",
  "critRate",
  "critDmgRate",
  "luckyRate",
  "luckyDmgRate",
  "blockRate",
  "luckyBlockRate",
  "hits",
  "hitsPerMinute",
];
export const DEFAULT_TANKED_SKILL_COLUMN_ORDER = [
  "skillId",
  "totalDmg",
  "dps",
  "effectiveTotal",
  "effectiveDps",
  "dmgPct",
  "critRate",
  "critDmgRate",
  "luckyRate",
  "luckyDmgRate",
  "blockRate",
  "luckyBlockRate",
  "hits",
  "hitsPerMinute",
  "avgDmg",
  "maxDmg",
  "minDmg",
  "property",
  "damageMode",
];
export const DEFAULT_DEATH_REPLAY_COLUMNS = {
  time: true,
  skill: true,
  source: true,
  damage: true,
  share: false,
  property: false,
  damageMode: false,
};
export const DEFAULT_DEATH_REPLAY_COLUMN_ORDER = [
  "time",
  "skill",
  "source",
  "damage",
  "share",
  "property",
  "damageMode",
];

function normalizeColumnOrder(
  order: readonly string[] | undefined,
  defaultOrder: readonly string[],
) {
  const allowedKeys = new Set(defaultOrder);
  const normalized: string[] = [];
  for (const key of order ?? []) {
    if (allowedKeys.has(key) && !normalized.includes(key)) {
      normalized.push(key);
    }
  }
  for (const key of defaultOrder) {
    if (!normalized.includes(key)) {
      normalized.push(key);
    }
  }
  return normalized;
}

export function normalizeTankedPlayerColumnOrder(
  order: readonly string[] | undefined,
) {
  return normalizeColumnOrder(order, DEFAULT_TANKED_PLAYER_COLUMN_ORDER);
}

export function normalizeDpsSkillColumnOrder(
  order: readonly string[] | undefined,
) {
  return normalizeColumnOrder(order, DEFAULT_DPS_SKILL_COLUMN_ORDER);
}

export function normalizeHealSkillColumnOrder(
  order: readonly string[] | undefined,
) {
  return normalizeColumnOrder(order, DEFAULT_HEAL_SKILL_COLUMN_ORDER);
}

export function normalizeTankedSkillColumnOrder(
  order: readonly string[] | undefined,
) {
  return normalizeColumnOrder(order, DEFAULT_TANKED_SKILL_COLUMN_ORDER);
}

export function normalizeDeathReplayColumnOrder(
  order: readonly string[] | undefined,
) {
  return normalizeColumnOrder(order, DEFAULT_DEATH_REPLAY_COLUMN_ORDER);
}

// Default sort settings for live tables
export const DEFAULT_LIVE_SORT_SETTINGS = {
  dpsPlayers: { sortKey: "totalDmg", sortDesc: true },
  dpsSkills: { sortKey: "totalDmg", sortDesc: true },
  healPlayers: { sortKey: "totalDmg", sortDesc: true },
  healSkills: { sortKey: "totalDmg", sortDesc: true },
  tankedPlayers: { sortKey: "totalDmg", sortDesc: true },
  tankedSkills: { sortKey: "totalDmg", sortDesc: true },
};

/** @deprecated Legacy hand-authored rule shape; migrated into inline bindings on startup. */
export type VoiceTriggerSetting =
  | { kind: "buffGained"; buffId: number }
  | { kind: "buffLost"; buffId: number }
  | { kind: "bossDbm"; baseSkillId: number };

/** @deprecated See `VoiceTriggerSetting`. */
export type VoiceRuleSetting = {
  id: string;
  enabled: boolean;
  trigger: VoiceTriggerSetting;
  phraseId: string;
  priority: number;
  cooldownMs: number;
};

export type VoiceQueuePolicySetting =
  | "dropLowPriority"
  | "interruptForHigherPriority";

export type VoiceGenerationBackendSetting = "auto" | "cpu" | "vulkan";
/**
 * New settings use the cloud preset. Saved choices take precedence, including
 * the local preset that follows each phrase and requires the local model.
 */
export type VoiceSourceSetting = "preset" | "clone" | "http";
export type VoiceModelDownloadSource = "auto" | "huggingFace" | "hfMirror";

export type VoiceSettingsConfig = {
  /** null follows the UI language, also when reset in another window. */
  defaultLanguage: VoiceLanguage | null;
  enabled: boolean;
  volume: number;
  queuePolicy: VoiceQueuePolicySetting;
  /** @deprecated Drained by the one-shot legacy migration in `$lib/voice/sync.svelte.ts`. */
  rules?: VoiceRuleSetting[];
  alertConfigs?: GameAlertVoiceConfigMap;
  /** Which recordings count down; missing means the bundled digits. */
  countdownVoice?: CountdownVoiceSetting;
  selectedProfileId: string | null;
  selectedHttpProviderId: string | null;
  selectedSource: VoiceSourceSetting;
  generationBackend: VoiceGenerationBackendSetting;
  modelDownloadSource: VoiceModelDownloadSource;
};

/** Normalize persisted selections before consumers can request synthesis. */
export function normalizeVoiceSettings(
  state:
    | VoiceSettingsConfig
    | (Omit<VoiceSettingsConfig, "selectedSource"> & {
        selectedSource: "fineTuned";
      }),
): VoiceSettingsConfig {
  return state.selectedSource === "fineTuned"
    ? { ...state, selectedSource: "preset" }
    : state;
}

export function createDefaultVoiceSettings(): VoiceSettingsConfig {
  return {
    enabled: false,
    volume: 1,
    queuePolicy: "dropLowPriority",
    alertConfigs: {},
    selectedProfileId: null,
    selectedHttpProviderId: CLOUD_CALM,
    defaultLanguage: null,
    selectedSource: "http",
    generationBackend: "auto",
    modelDownloadSource: "auto",
  };
}

/**
 * Where a voice binding's spoken text comes from. `auto` derives a template
 * phrase from the subject's display name (see `$lib/voice/subjects/*`);
 * `custom` lets the user type their own short line; `phrase` points at an
 * existing entry in the phrase library for reuse across bindings.
 *
 * `auto` and `custom` text is generated into managed phrases; either can
 * pin the voice it is generated with (`generationSource`, otherwise the
 * voice settings' source). Language overrides are independent of the voice.
 */
export type VoicePhraseBinding =
  | {
      source: "auto";
      language?: VoiceLanguage | undefined;
      generationSource?: VoiceBindingGenerationSource | undefined;
    }
  | {
      source: "custom";
      text: string;
      language?: VoiceLanguage | undefined;
      /** @deprecated Read only for pre-language settings. */
      httpLanguage?: VoiceLanguage | undefined;
      generationSource?: VoiceBindingGenerationSource | undefined;
    }
  | { source: "phrase"; phraseId: string };

/** A voice pinned on one binding, overriding the voice settings' source. */
export type VoiceBindingGenerationSource =
  | { mode: "preset"; locale: "zh-CN" | "en-US" | "ja-JP" }
  | { mode: "http"; providerId: string };

/**
 * A shared digit set per language. `auto` uses bundled recordings;
 * `custom` is the same ten digits generated with the user's
 * voice, kept apart from the bundled ones so switching back is always
 * possible. A custom digit without audio is spoken by its bundled twin.
 */
export type CountdownVoiceSetting =
  | { source: "auto" }
  | {
      source: "custom";
      generationSource?: VoiceBindingGenerationSource | undefined;
    };

export function createDefaultVoicePhraseBinding(): VoicePhraseBinding {
  return { source: "auto" };
}

export const MIN_VOICE_PRIORITY = 0;
export const MAX_VOICE_PRIORITY = 255;

export const VOICE_PRIORITY_TIERS = [
  { id: "default", value: undefined },
  { id: "low", value: 50 },
  { id: "medium", value: 100 },
  { id: "high", value: 150 },
  { id: "urgent", value: 200 },
] as const;

/** Converts persisted/user-provided values to the u8 range expected by Rust. */
export function resolveVoicePriority(priority: number | undefined): number {
  if (priority === undefined || !Number.isFinite(priority)) {
    return MIN_VOICE_PRIORITY;
  }
  return Math.min(
    MAX_VOICE_PRIORITY,
    Math.max(MIN_VOICE_PRIORITY, Math.round(priority)),
  );
}

/** A single trigger (e.g. "buff gained") toggled on/off with its phrase. */
/**
 * One row of an event's per-tier phrases: a fantasy remodel stage from
 * `fromTier` to `toTier` (both inclusive, 0-5) speaks `phrase` instead of
 * the event's own phrase. Custom text may use the tier placeholder; auto
 * speaks the event's auto text (also what a shared library phrase becomes
 * when it cannot travel).
 */
export type VoiceTierRange = {
  fromTier: number;
  toTier: number;
  phrase: VoicePhraseBinding;
};

export type VoiceEventConfig = {
  enabled: boolean;
  phrase: VoicePhraseBinding;
  /**
   * Buff / monster-buff gained and lost, local buff stacks, teammate
   * fantasy cast only. Tiers no row covers, and an unknown tier, speak
   * `phrase`.
   */
  tierRanges?: VoiceTierRange[] | undefined;
  /** Monster skill only. An absent value starts the phrase on detection. */
  castDelaySeconds?: number | undefined;
  /** Monster skill only. Count down to the end of its display time. */
  castCountdown?: boolean | undefined;
  /** 0 = lowest, 255 = highest. Missing values use the lowest priority. */
  priority?: number | undefined;
};

export const GAME_ALERT_KINDS = [
  "matchReady",
  "readyCheck",
  "teamVote",
] as const;
export type GameAlertKind = (typeof GAME_ALERT_KINDS)[number];
export type GameAlertVoiceConfigMap = Partial<
  Record<GameAlertKind, VoiceEventConfig>
>;

export function ensureGameAlertVoiceConfigs(
  configs: GameAlertVoiceConfigMap | null | undefined,
): GameAlertVoiceConfigMap {
  return { ...(configs ?? {}) };
}

/** Like `VoiceEventConfig`, but for triggers that fire ahead of an expiry. */
export type VoiceExpiringEventConfig = VoiceEventConfig & {
  secondsBefore: number;
  /**
   * Start earlier by the phrase's length, so it has finished speaking at
   * `secondsBefore` instead of starting there.
   */
  finishBefore?: boolean | undefined;
  /** After the phrase, count the remaining seconds down, one per second. */
  countdown?: boolean | undefined;
};

export function createDefaultVoiceEventConfig(): VoiceEventConfig {
  return { enabled: false, phrase: createDefaultVoicePhraseBinding() };
}

export function createDefaultVoiceExpiringEventConfig(
  secondsBefore = 5,
): VoiceExpiringEventConfig {
  return { ...createDefaultVoiceEventConfig(), secondsBefore };
}

/**
 * Like `VoiceEventConfig`, but for a local buff's layer count: speaks once
 * it rises to `minStacks` or above, once per climb or on every layer.
 */
export type VoiceStacksEventConfig = VoiceEventConfig & {
  minStacks: number;
  repeat: BuffStackRepeat;
};

export function createDefaultVoiceStacksEventConfig(): VoiceStacksEventConfig {
  return { ...createDefaultVoiceEventConfig(), minStacks: 2, repeat: "once" };
}

/** Voice bindings for a target's buff: gained / about to expire / lost. */
export type MonsterBuffVoiceConfig = {
  gained?: VoiceEventConfig;
  expiring?: VoiceExpiringEventConfig;
  lost?: VoiceEventConfig;
};

export type MonsterBuffVoiceConfigMap = Record<string, MonsterBuffVoiceConfig>;

/** A local buff also speaks on its layer count. */
export type BuffVoiceConfig = MonsterBuffVoiceConfig & {
  stacks?: VoiceStacksEventConfig;
};

export type BuffVoiceConfigMap = Record<string, BuffVoiceConfig>;

export function ensureBuffVoiceConfigs(
  configs: BuffVoiceConfigMap | null | undefined,
): BuffVoiceConfigMap {
  const next: BuffVoiceConfigMap = {};
  for (const [buffId, config] of Object.entries(configs ?? {})) {
    if (config.gained || config.expiring || config.lost || config.stacks) {
      next[buffId] = config;
    }
  }
  return next;
}

/** Voice bindings for one slot of a counter rule. */
export type CounterSlotVoiceConfig = {
  threshold?: VoiceEventConfig;
  expiring?: VoiceExpiringEventConfig;
};

export type CounterVoiceConfigMap = Record<string, CounterSlotVoiceConfig>;
export type PresetCounterVoiceConfigMap = Record<string, CounterVoiceConfigMap>;

export function ensureCounterVoiceConfigs(
  configs: CounterVoiceConfigMap | null | undefined,
): CounterVoiceConfigMap {
  const next: CounterVoiceConfigMap = {};
  for (const [slotId, config] of Object.entries(configs ?? {})) {
    const parsedSlotId = Number(slotId);
    if (!Number.isInteger(parsedSlotId) || parsedSlotId <= 0 || !config) {
      continue;
    }
    if (config.threshold || config.expiring) {
      next[slotId] = config;
    }
  }
  return next;
}

export function ensurePresetCounterVoiceConfigs(
  configs: PresetCounterVoiceConfigMap | null | undefined,
): PresetCounterVoiceConfigMap {
  const next: PresetCounterVoiceConfigMap = {};
  for (const [ruleId, slotConfigs] of Object.entries(configs ?? {})) {
    const parsedRuleId = Number(ruleId);
    if (!Number.isInteger(parsedRuleId) || parsedRuleId <= 0) continue;
    const normalized = ensureCounterVoiceConfigs(slotConfigs);
    if (Object.keys(normalized).length > 0) {
      next[ruleId] = normalized;
    }
  }
  return next;
}

export function hasEnabledCounterVoiceConfig(
  configs: CounterVoiceConfigMap | null | undefined,
): boolean {
  return Object.values(ensureCounterVoiceConfigs(configs)).some(
    (config) => config.threshold?.enabled || config.expiring?.enabled,
  );
}

/** Voice bindings for one boss DBM mechanic: on cast / about to expire. */
export type DbmVoiceConfig = {
  onCast?: VoiceEventConfig;
  expiring?: VoiceExpiringEventConfig;
};

export type DbmVoiceConfigMap = Record<string, DbmVoiceConfig>;

/** Voice bindings for one monster-skill entry: when a nearby monster casts it. */
export type MonsterSkillVoiceConfig = {
  onCast?: VoiceEventConfig;
};

export type MonsterSkillVoiceConfigMap = Record<
  string,
  MonsterSkillVoiceConfig
>;

/**
 * Voice bindings for one battle-roster watched skill: when a monster on the
 * roster casts it, and `secondsBefore` the moment one may cast it (again) —
 * the end of the cooldown the skill cell counts down.
 */
export type RosterSkillVoiceConfig = MonsterSkillVoiceConfig & {
  readyIn?: VoiceExpiringEventConfig;
};

export type RosterSkillVoiceConfigMap = Record<string, RosterSkillVoiceConfig>;

/** Voice bindings for one fantasy: when a teammate casts it. */
export type TeammateFantasyVoiceConfig = {
  cast?: VoiceEventConfig;
};

export type TeammateFantasyVoiceConfigMap = Record<
  string,
  TeammateFantasyVoiceConfig
>;

/** Teammate fantasy voice configs without the empty entries. */
export function ensureTeammateFantasyVoiceConfigs(
  configs: TeammateFantasyVoiceConfigMap | null | undefined,
): TeammateFantasyVoiceConfigMap {
  const next: TeammateFantasyVoiceConfigMap = {};
  for (const [skillId, config] of Object.entries(configs ?? {})) {
    if (config?.cast) next[skillId] = config;
  }
  return next;
}

/** Monster-skill or roster-skill voice configs without the empty entries. */
export function ensureMonsterSkillVoiceConfigs<
  C extends RosterSkillVoiceConfig,
>(configs: Record<string, C> | null | undefined): Record<string, C> {
  const next: Record<string, C> = {};
  for (const [skillId, config] of Object.entries(configs ?? {})) {
    if (config?.onCast || config?.readyIn) {
      next[skillId] = config;
    }
  }
  return next;
}

export function ensureDbmVoiceConfigs(
  configs: DbmVoiceConfigMap | null | undefined,
): DbmVoiceConfigMap {
  const next: DbmVoiceConfigMap = {};
  for (const [baseSkillId, config] of Object.entries(configs ?? {})) {
    if (config.onCast || config.expiring) {
      next[baseSkillId] = config;
    }
  }
  return next;
}

/**
 * Voice bindings for one skill of the local player. The profile's skill
 * voice list is independent of the cooldown HUD list (`monitoredSkillIds`).
 */
export type SkillVoiceConfig = {
  /** Fires on every cast start. */
  cast?: VoiceEventConfig;
  /** Fires when the cooldown ends (every charge back for charge skills). */
  ready?: VoiceEventConfig;
  /** Fires `secondsBefore` the cooldown ends (or the next charge is back). */
  readyIn?: VoiceExpiringEventConfig;
};

/** Keyed by base skill id (as a string). */
export type SkillVoiceConfigMap = Record<string, SkillVoiceConfig>;

export function ensureSkillVoiceConfigs(
  configs: SkillVoiceConfigMap | null | undefined,
): SkillVoiceConfigMap {
  const next: SkillVoiceConfigMap = {};
  for (const [skillId, config] of Object.entries(configs ?? {})) {
    if (!config) continue;
    if (config.cast || config.ready || config.readyIn) {
      next[skillId] = config;
    }
  }
  return next;
}

/** Voice bindings for one entity-duration watch entry. */
export type EntityVoiceConfig = {
  appeared?: VoiceEventConfig;
  /** Only meaningful when the entry has a configured duration. */
  expiring?: VoiceExpiringEventConfig;
  gone?: VoiceEventConfig;
};

/**
 * Keyed by the watch entry's monster id (`entityVoiceConfigKey`): entries
 * are unique per monster id, so the binding follows its entry when the
 * entry's scope changes. Settings written before that used
 * `"{monsterId}:{scope}"`; voice pruning re-keys those on the next write.
 */
export type EntityVoiceConfigMap = Record<string, EntityVoiceConfig>;

export function entityVoiceConfigKey(monsterId: number): string {
  return String(monsterId);
}

/**
 * Parses a canonical (`"179901"`) or pre-rekey (`"179901:self"`) key; the
 * latter carries the scope it was written for.
 */
export function parseEntityVoiceConfigKey(
  key: string,
): { monsterId: number; scope?: EntityDurationScope } | null {
  const match = /^(\d+)(?::(self|any))?$/.exec(key);
  if (!match) return null;
  const monsterId = Number(match[1]);
  if (!Number.isSafeInteger(monsterId) || monsterId <= 0) return null;
  return match[2]
    ? { monsterId, scope: match[2] as EntityDurationScope }
    : { monsterId };
}

export function ensureEntityVoiceConfigs(
  configs: EntityVoiceConfigMap | null | undefined,
): EntityVoiceConfigMap {
  const next: EntityVoiceConfigMap = {};
  for (const [key, config] of Object.entries(configs ?? {})) {
    if (!config || !parseEntityVoiceConfigKey(key)) continue;
    if (config.appeared || config.expiring || config.gone) {
      next[key] = config;
    }
  }
  return next;
}

export type TeammateInspectionMode = "alt" | "shortcut";
export type ShortcutSettingId = Exclude<
  keyof typeof DEFAULT_SETTINGS.shortcuts,
  "inspectTeammateMode"
>;

/** Older profiles only stored the optional global shortcut. */
export function normalizeInspectionMode(
  shortcuts: Partial<typeof DEFAULT_SETTINGS.shortcuts>,
): TeammateInspectionMode {
  return (
    shortcuts.inspectTeammateMode ??
    (shortcuts.inspectTeammate ? "shortcut" : "alt")
  );
}

export function teammateInspectionKey(): string {
  const shortcuts = SETTINGS.shortcuts.state;
  return shortcuts.inspectTeammateMode === "alt"
    ? "Alt"
    : shortcuts.inspectTeammate;
}

export type Point = {
  x: number;
  y: number;
};

export type MinimapPanelRect = Point & {
  width: number;
  scale: number;
};

export type MinimapEntityColors = {
  local: string;
  teammate: string;
  boss: string;
};

export type MinimapLocalRing = {
  enabled: boolean;
  color: string;
  width: number;
};

export type MinimapLocalFacing = {
  enabled: boolean;
};

export type MinimapEntitySizes = {
  local: number;
  teammate: number;
  boss: number;
  other: number;
};

/**
 * Default backdrop opacity of each minimap panel. Exported so the overlay can
 * fall back to them without building a whole default config (the overlay
 * window never runs the settings page's defaults backfill).
 */
export const DEFAULT_MINIMAP_MAP_BACKGROUND_OPACITY = 0.68;
export const DEFAULT_MINIMAP_INFO_BACKGROUND_OPACITY = 0.76;

export type MinimapInfoPanelStyle = {
  backgroundOpacity: number;
};

/**
 * Map panel backdrop. Only the base fill follows `backgroundOpacity`; arena
 * lines, mechanic regions and entity dots keep their own alpha so the map
 * stays readable when the backdrop is fully transparent.
 */
export type MinimapMapPanelStyle = {
  backgroundOpacity: number;
};

/**
 * How dead team members (local player + teammates) render on the minimap.
 * Overrides mechanic coloring entirely while a team member is dead.
 */
export type MinimapDeadStyle = {
  shape: "default" | "x";
  color: string;
  opacity: number;
};

export type MinimapConfig = {
  /**
   * Whether the user wants the dungeon-mechanic overlay at all. Matches the
   * `enabled` switch the skill/monster monitors already have, so all three HUD
   * domains are controlled the same way.
   */
  enabled: boolean;
  autoHideInDailyScenes: boolean;
  hideNormalTeammates: boolean;
  hideAllTeammates: boolean;
  showBoss: boolean;
  showMarkers: boolean;
  showTeamMarks: boolean;
  showMapPanel: boolean;
  showInfoPanel: boolean;
  mapPanel: MinimapPanelRect;
  infoPanel: MinimapPanelRect;
  entityColors: MinimapEntityColors;
  entitySizes: MinimapEntitySizes;
  markerColors: MinimapMarkerColors;
  localRing: MinimapLocalRing;
  localFacing: MinimapLocalFacing;
  mapPanelStyle: MinimapMapPanelStyle;
  infoPanelStyle: MinimapInfoPanelStyle;
  deadStyle: MinimapDeadStyle;
  /**
   * Voice bindings for scene-specific mechanic cues (see
   * `SceneDefinition.voiceCues` in the minimap overlay), keyed by cue id.
   * Each cue has a single on-trigger event, unlike buffs/DBM which also
   * support expiring/lost.
   */
  mechanicVoiceConfigs?: MechanicVoiceConfigMap;
};

export type MechanicVoiceConfigMap = Record<string, VoiceEventConfig>;

export function ensureMechanicVoiceConfigs(
  configs: MechanicVoiceConfigMap | null | undefined,
): MechanicVoiceConfigMap {
  const next: MechanicVoiceConfigMap = {};
  for (const [cueId, config] of Object.entries(configs ?? {})) {
    if (config) next[cueId] = config;
  }
  return next;
}

export type PanelAttrConfig = {
  attrId: number;
  label: string;
  color: string;
  enabled: boolean;
  format: "percent" | "integer";
};

export const AVAILABLE_PANEL_ATTRS: PanelAttrConfig[] = [
  {
    attrId: 11720,
    label: "攻速",
    color: "#6ee7ff",
    enabled: false,
    format: "percent",
  },
  {
    attrId: 11710,
    label: "暴击率",
    color: "#ff7a7a",
    enabled: false,
    format: "percent",
  },
  {
    attrId: 11930,
    label: "急速",
    color: "#facc15",
    enabled: false,
    format: "percent",
  },
  {
    attrId: 11780,
    label: "幸运",
    color: "#a78bfa",
    enabled: false,
    format: "percent",
  },
  {
    attrId: 11940,
    label: "精通",
    color: "#60a5fa",
    enabled: false,
    format: "percent",
  },
  {
    attrId: 11950,
    label: "全能",
    color: "#34d399",
    enabled: false,
    format: "percent",
  },
  {
    attrId: 11760,
    label: "冷却缩减",
    color: "#f97316",
    enabled: false,
    format: "percent",
  },
  {
    attrId: 11960,
    label: "冷却加速",
    color: "#38bdf8",
    enabled: false,
    format: "percent",
  },
  {
    attrId: 11010,
    label: "力量",
    color: "#f87171",
    enabled: false,
    format: "integer",
  },
  {
    attrId: 11020,
    label: "智力",
    color: "#818cf8",
    enabled: false,
    format: "integer",
  },
  {
    attrId: 11030,
    label: "敏捷",
    color: "#4ade80",
    enabled: false,
    format: "integer",
  },
  {
    attrId: 11330,
    label: "物理攻击",
    color: "#fb923c",
    enabled: false,
    format: "integer",
  },
  {
    attrId: 11340,
    label: "魔法攻击",
    color: "#c084fc",
    enabled: false,
    format: "integer",
  },
  {
    attrId: 11730,
    label: "施法速度",
    color: "#22d3ee",
    enabled: false,
    format: "percent",
  },
  {
    attrId: 12510,
    label: "暴击伤害",
    color: "#f472b6",
    enabled: false,
    format: "percent",
  },
  {
    attrId: 12530,
    label: "幸运伤害倍率",
    color: "#d8b4fe",
    enabled: false,
    format: "percent",
  },
  {
    attrId: 12540,
    label: "格挡伤害减免",
    color: "#86efac",
    enabled: false,
    format: "percent",
  },
  {
    attrId: 11810,
    label: "护盾强度",
    color: "#7dd3fc",
    enabled: false,
    format: "percent",
  },
  {
    attrId: 11970,
    label: "格挡",
    color: "#fbbf24",
    enabled: false,
    format: "percent",
  },
  {
    attrId: 11350,
    label: "物理防御",
    color: "#fdba74",
    enabled: false,
    format: "integer",
  },
  {
    attrId: 11500,
    label: "全元素攻击",
    color: "#e2e8f0",
    enabled: false,
    format: "integer",
  },
  {
    attrId: 11510,
    label: "火元素攻击",
    color: "#ef4444",
    enabled: false,
    format: "integer",
  },
  {
    attrId: 11520,
    label: "冰元素攻击",
    color: "#38bdf8",
    enabled: false,
    format: "integer",
  },
  {
    attrId: 11530,
    label: "森元素攻击",
    color: "#22c55e",
    enabled: false,
    format: "integer",
  },
  {
    attrId: 11540,
    label: "雷元素攻击",
    color: "#a855f7",
    enabled: false,
    format: "integer",
  },
  {
    attrId: 11550,
    label: "风元素攻击",
    color: "#06b6d4",
    enabled: false,
    format: "integer",
  },
  {
    attrId: 11560,
    label: "岩元素攻击",
    color: "#d97706",
    enabled: false,
    format: "integer",
  },
  {
    attrId: 11570,
    label: "光元素攻击",
    color: "#fbbf24",
    enabled: false,
    format: "integer",
  },
  {
    attrId: 11580,
    label: "暗元素攻击",
    color: "#6366f1",
    enabled: false,
    format: "integer",
  },
  {
    attrId: 13100,
    label: "全元素加成",
    color: "#e2e8f0",
    enabled: false,
    format: "percent",
  },
  {
    attrId: 13110,
    label: "火元素加成",
    color: "#ef4444",
    enabled: false,
    format: "percent",
  },
  {
    attrId: 13120,
    label: "冰元素加成",
    color: "#38bdf8",
    enabled: false,
    format: "percent",
  },
  {
    attrId: 13130,
    label: "森元素加成",
    color: "#22c55e",
    enabled: false,
    format: "percent",
  },
  {
    attrId: 13140,
    label: "雷元素加成",
    color: "#a855f7",
    enabled: false,
    format: "percent",
  },
  {
    attrId: 13150,
    label: "风元素加成",
    color: "#06b6d4",
    enabled: false,
    format: "percent",
  },
  {
    attrId: 13160,
    label: "岩元素加成",
    color: "#d97706",
    enabled: false,
    format: "percent",
  },
  {
    attrId: 13170,
    label: "光元素加成",
    color: "#fbbf24",
    enabled: false,
    format: "percent",
  },
  {
    attrId: 13180,
    label: "暗元素加成",
    color: "#6366f1",
    enabled: false,
    format: "percent",
  },
];

export type OverlayPositions = {
  /** @deprecated Placement of the single-grid skill CD HUD, kept as the
   * fallback for region 1 and for older builds importing new exports. */
  skillCdGroup: Point;
  resourceGroup: Point;
  textBuffPanel: Point;
  specialBuffGroup: Point;
  panelAttrGroup: Point;
  customPanelGroup: Point;
  shieldDetailGroup: Point;
  buffCoverageGroup: Point;
  iconBuffPositions: Record<number, Point>;
  categoryIconPositions?: Partial<Record<BuffCategoryKey, Point>>;
};

export type OverlaySizes = {
  /** @deprecated See `OverlayPositions.skillCdGroup`. */
  skillCdGroupScale: number;
  resourceGroupScale: number;
  textBuffPanelScale: number;
  panelAttrGroupScale: number;
  customPanelGroupScale: number;
  shieldDetailGroupScale: number;
  buffCoverageGroupScale: number;
  panelAttrGap: number;
  panelAttrFontSize: number;
  panelAttrColumnGap: number;
  panelAttrTextStyle: PanelTextStyle;
  iconBuffSizes: Record<number, number>;
  categoryIconSizes?: Partial<Record<BuffCategoryKey, number>>;
};

export type OverlayVisibility = {
  showSkillCdGroup: boolean;
  showResourceGroup: boolean;
  showPanelAttrGroup: boolean;
  showCustomPanelGroup: boolean;
  showShieldDetailGroup: boolean;
  showBuffCoverageGroup: boolean;
};

export type OverlayTextStyle = {
  textShadowEnabled: boolean;
  backgroundEnabled: boolean;
  backgroundOpacity: number;
};

/**
 * A HUD text panel's shadow / background. With `followBase` the panel draws
 * its page's default text style instead and keeps these values for when it
 * stops following.
 */
export type PanelTextStyle = OverlayTextStyle & { followBase: boolean };

export type CustomPanelStyle = {
  gap: number;
  columnGap: number;
  fontSize: number;
  nameColor: string;
  valueColor: string;
  progressColor: string;
  progressOpacity: number;
} & PanelTextStyle &
  TextRowTrack &
  TextRowLayout &
  RowStyleRef;

/** Battle roster panel: its row width is the HP column's (always set);
 * the skill column comes on top of it. */
export type RosterPanelStyle = CustomPanelStyle;

export type TeammateBuffColumnKey =
  | `buff:${number}`
  | `category:${BuffCategoryKey}`;

/** Per-column overrides of the matrix colors; unset keeps the panel color. */
export type TeammateBuffColumnStyle = {
  progressColor?: string;
  valueColor?: string;
};

export type TeammateBuffColumnStyleMap = Partial<
  Record<TeammateBuffColumnKey, TeammateBuffColumnStyle>
>;

/** Where dead teammates' rows go relative to the living ones. */
export const TEAMMATE_DEAD_ROW_PLACEMENTS = ["last", "first", "keep"] as const;

export type TeammateDeadRowPlacement =
  (typeof TEAMMATE_DEAD_ROW_PLACEMENTS)[number];

export const TEAMMATE_BUFF_LAYOUT_MODES = ["matrix", "compact"] as const;

export type TeammatePanelStyle = CustomPanelStyle & {
  layoutMode: (typeof TEAMMATE_BUFF_LAYOUT_MODES)[number];
  rowHeight: number;
  nameColumnWidth: number;
  buffColumnWidth: number;
  deadNameColor: string;
  deadRowPlacement: TeammateDeadRowPlacement;
  /** Show countdowns at 0.1s precision instead of whole seconds. */
  preciseTimer: boolean;
};

export const TEAMMATE_CD_DISPLAY_MODES = ["slots", "list"] as const;

/**
 * `slots` draws each teammate's icons beside their row of the in-game team
 * panel; `list` is a standalone panel of name rows.
 */
export type TeammateCdDisplayMode = (typeof TEAMMATE_CD_DISPLAY_MODES)[number];

export const TEAMMATE_CD_SLOT_SIDES = ["left", "right"] as const;

/** Which way a row's icons extend from its anchor. */
export type TeammateCdSlotSide = (typeof TEAMMATE_CD_SLOT_SIDES)[number];

export const TEAMMATE_CD_SLOT_KINDS = ["five", "twenty"] as const;

/** The game draws five- and twenty-member teams with different panels. */
export type TeammateCdSlotKind = (typeof TEAMMATE_CD_SLOT_KINDS)[number];

/**
 * Icons beside the five-member team panel. Where its rows are follows from
 * the game window; `nudge` fine-tunes the whole grid in game UI units.
 */
export type TeammateCdFiveSlots = {
  side: TeammateCdSlotSide;
  firstIconGap: number;
  nudge: Point;
};

/**
 * Icons beside the twenty-member team panel: groups 1/3 form the left
 * column, 2/4 the right one.
 */
export type TeammateCdTwentySlots = {
  leftSide: TeammateCdSlotSide;
  rightSide: TeammateCdSlotSide;
  leftFirstIconGap: number;
  rightFirstIconGap: number;
  nudge: Point;
};

/**
 * Teammate icons beside the in-game team panel. Sizes are in game UI units
 * (px of a 1920×1080 game window) and scale with the game's UI.
 */
export type TeammateCdSlotLayout = {
  /** The inspected teammate's card, relative to the game's UI scale. */
  detailScalePercent: number;
  iconSize: number;
  iconGap: number;
  /** The grid the editor previews while not in a team. */
  previewKind: TeammateCdSlotKind;
  /** Each teammate's spec, short, below the class icon of their card. */
  showSpec: boolean;
  five: TeammateCdFiveSlots;
  twenty: TeammateCdTwentySlots;
};

/** Teammate skill-cooldown panel (team sharing). */
export type TeammateCdPanelStyle = {
  displayMode: TeammateCdDisplayMode;
  slots: TeammateCdSlotLayout;
  iconSize: number;
  iconGap: number;
  rowGap: number;
  /** `0` hides the name column. */
  nameColumnWidth: number;
  fontSize: number;
  nameColor: string;
  deadNameColor: string;
  deadRowPlacement: TeammateDeadRowPlacement;
  showClassIcon: boolean;
} & PanelTextStyle;

/**
 * Class skill ids shown per teammate class, keyed by `classKey` from
 * `class_skill_configs.json`, in display order. Duty skills are chosen once
 * for every class (`teammateCdDutySkills`) and never appear here.
 */
export type TeammateCdSkillMap = Partial<Record<string, number[]>>;

/** Numbers on the weapon resource bar sections. */
export type ResourceTextStyle = {
  /** `now/max` size (the game's 18px); the shield number and the orb
   * percentage keep their in-game ratio to it. */
  fontSize: number;
  color: string;
};

export type ShieldDetailStyle = {
  fontSize: number;
  barWidth: number;
  gap: number;
  showHpBar: boolean;
  showTotalShieldBar: boolean;
  showShieldEntries: boolean;
  hpColor: string;
  shieldColor: string;
  healShieldColor: string;
} & PanelTextStyle;

export type MonsterOverlayPositions = {
  monsterBuffPanel: Point;
  teammateBuffPanel: Point;
  teammateCdPanel: Point;
  hatePanel: Point;
  fantasyPanel: Point;
  bossDbmPanel: Point;
  stunPanel: Point;
  hpPanel: Point;
  entityDurationPanel: Point;
  monsterSkillPanel: Point;
  rosterPanel: Point;
};

export type MonsterOverlaySizes = {
  monsterBuffPanelScale: number;
  teammateBuffPanelScale: number;
  teammateCdPanelScale: number;
  hatePanelScale: number;
  fantasyPanelScale: number;
  bossDbmPanelScale: number;
  stunPanelScale: number;
  hpPanelScale: number;
  entityDurationPanelScale: number;
  monsterSkillPanelScale: number;
  rosterPanelScale: number;
};

export type MonsterOverlayVisibility = {
  showMonsterBuffPanel: boolean;
  showTeammateBuffPanel: boolean;
  showTeammateCdPanel: boolean;
  showHatePanel: boolean;
  showFantasyPanel: boolean;
  showBossDbmPanel: boolean;
  showStunPanel: boolean;
  showHpPanel: boolean;
  showEntityDurationPanel: boolean;
  showMonsterSkillPanel: boolean;
  showRosterPanel: boolean;
};

/**
 * Battle roster panel options: the panel lists every monster the team is
 * fighting.
 */
export type MonsterRosterOptions = {
  /** Normal and elite monsters listed by name in rank order; the rest fold
   * into one strip of mini bars. Bosses are always listed. */
  normalRows: number;
  hpSortDirection: "asc" | "desc";
  /** Tank view: counts and lists monsters attacking someone else. */
  tankMode: boolean;
  /** Rank monsters attacking someone else before the rest, each group by
   * HP%. */
  notAttackingMeFirst: boolean;
  showHpValue: boolean;
  showDistance: boolean;
};

export type BuffAlertRule = {
  thresholdSeconds: number;
  highlightColor: string;
  flash: boolean;
  flashIntervalMs?: number;
  applyToProgress?: boolean;
};

export type BuffAlertMap = Record<string, BuffAlertRule>;

/** Who must have summoned a watched entity for it to be displayed. */
export type EntityDurationScope = "self" | "any";

/**
 * One monster-monitor "entity duration" watch: when an entity with
 * `monsterId` appears nearby, a countdown of `durationMs` starts; the row
 * disappears when the entity does. No `durationMs` shows an open-ended row.
 * `merge` folds each caster's entities with the id into one row that counts
 * down to the soonest expiry.
 */
export type EntityDurationEntry = {
  id: string;
  monsterId: number;
  label: string;
  durationMs?: number;
  scope: EntityDurationScope;
  merge?: boolean;
  presetKey?: string;
  /** Kept off the panel; still voiced (absent: shown). */
  hidden?: boolean;
};

/**
 * One monster-monitor "monster skill" watch: when any nearby monster casts
 * `skillId`, a row shows its name for `displayMs`; a recast restarts it.
 * An empty `label` falls back to the game's skill name. `countdown` also
 * shows the remaining time and a draining bar, for a skill that announces
 * another one `displayMs` later.
 */
export type MonsterSkillWatchEntry = {
  skillId: number;
  label: string;
  displayMs: number;
  countdown?: boolean;
  /** Kept off the panel; still voiced (absent: shown). */
  hidden?: boolean;
};

/**
 * One skill watched on the battle roster: monsters that can cast it always
 * get a row, with a cell at the end showing its cooldown, sing bar or cast.
 * An empty `label` falls back to the game's skill name; no
 * `cooldownSeconds` uses the skill table.
 */
export type RosterSkillEntry = {
  skillId: number;
  label: string;
  cooldownSeconds?: number;
};

export type MonsterMonitorConfig = {
  enabled: boolean;
  autoHideInDailyScenes: boolean;
  hateListMaxDisplay: number;
  monsterBuffPanels: MonsterBuffPanel[];
  selfAppliedMonitorAll: boolean;
  teammateBuffIds: number[];
  teammateBuffCategories?: BuffCategoryKey[];
  teammateBuffColumnOrder?: TeammateBuffColumnKey[];
  /** Pruned to the configured columns whenever a column is removed. */
  teammateBuffColumnStyles?: TeammateBuffColumnStyleMap;
  /** Fantasy skill ids shown on the fantasy panel. */
  fantasyWhitelistSkillIds: number[];
  /** Keyed by fantasy skill id (as a string). */
  fantasyAliases: Record<string, string>;
  dbmAliases: Record<string, string>;
  /** Keyed by boss DBM base skill id (as a string). */
  dbmVoiceConfigs?: DbmVoiceConfigMap;
  /**
   * Voice bindings for the current attack target's buffs, keyed by buff
   * base id (as a string). The skill-monitor profile's `buffVoiceConfigs`
   * without the local-only layer-count event.
   */
  monsterBuffVoiceConfigs?: MonsterBuffVoiceConfigMap;
  /** Voice bindings for entity-duration entries, keyed `"{monsterId}:{scope}"`. */
  entityVoiceConfigs?: EntityVoiceConfigMap;
  /** Voice bindings for monster-skill entries, keyed by skill id (as a string). */
  monsterSkillVoiceConfigs?: MonsterSkillVoiceConfigMap;
  /**
   * Voice bindings for the battle roster's watched skills, keyed by skill id
   * (as a string). Spoken only for monsters on the roster.
   */
  rosterSkillVoiceConfigs?: RosterSkillVoiceConfigMap;
  /**
   * Voice bindings for teammates' fantasy casts, keyed by fantasy skill id
   * (as a string). A list of its own: the fantasy panel's whitelist plays
   * no part.
   */
  teammateFantasyVoiceConfigs?: TeammateFantasyVoiceConfigMap;
  fantasyShowAll: boolean;
  buffPriorityIds: number[];
  buffAlerts: BuffAlertMap;
  overlayPositions: MonsterOverlayPositions;
  overlaySizes: MonsterOverlaySizes;
  overlayVisibility: MonsterOverlayVisibility;
  panelStyle: CustomPanelStyle;
  teammatePanelStyle: TeammatePanelStyle;
  teammateCdSkills: TeammateCdSkillMap;
  /** Duty skills, chosen once for every class; drawn after the fantasies
   * and before the class skills. */
  teammateCdDutySkills: number[];
  /** Each teammate's two equipped fantasies, before the selected skills. */
  teammateCdShowFantasies: boolean;
  teammateCdPanelStyle: TeammateCdPanelStyle;
  hatePanelStyle: CustomPanelStyle;
  fantasyPanelStyle: CustomPanelStyle;
  bossDbmPanelStyle: CustomPanelStyle;
  stunPanelStyle: CustomPanelStyle;
  hpPanelStyle: CustomPanelStyle;
  entityDurationEntries: EntityDurationEntry[];
  entityDurationPanelStyle: CustomPanelStyle;
  /** Debug: also show the local player's entities not on the list. */
  entityDurationMonitorAll: boolean;
  monsterSkillMonitorAll: boolean;
  monsterSkillEntries: MonsterSkillWatchEntry[];
  monsterSkillPanelStyle: CustomPanelStyle;
  roster: MonsterRosterOptions;
  rosterSkillEntries: RosterSkillEntry[];
  rosterPanelStyle: RosterPanelStyle;
  /** Default text style the monster panels follow (`followBase`). */
  hudTextStyle: OverlayTextStyle;
};

export type TextBuffPanelDisplayMode = "modern" | "classic";

export type TextBuffPanelStyle = CustomPanelStyle & {
  displayMode: TextBuffPanelDisplayMode;
};

export type BuffDisplayMode = "individual" | "grouped";

export type BuffAliasMap = ConfigBuffAliasMap;

/** How a custom-panel buff entry renders: `timer` counts down while the buff
 * is active; `active` always shows the row with the active state only. */
export type InlineBuffFormat = "timer" | "active";

export type InlineBuffEntry = {
  id: string;
  sourceType: "buff" | "counter";
  sourceId: number;
  counterSlotId?: number;
  hideWhenZero?: boolean;
  label: string;
  format: InlineBuffFormat;
};

/** One watched buff in the coverage monitor. `showInLive: false` entries are
 * still recorded to history but hidden from the live HUD (buffs that only
 * ever appear on teammates would otherwise sit at a permanent 0%). */
export type BuffCoverageEntry = {
  id: string;
  buffId: number;
  label: string;
  showInLive: boolean;
};

export const MAX_BUFF_COVERAGE_ENTRIES = 32;

export type BuffCoverageStyle = {
  fontSize: number;
  gap: number;
  nameColor: string;
  valueColor: string;
  progressColor: string;
  progressOpacity: number;
  showName: boolean;
  showRemaining: boolean;
  showCount: boolean;
  showStateDot: boolean;
  showProgress: boolean;
} & PanelTextStyle;

/** A counter rule built in the counter editor: the same `sources` +
 * `effectSlots` shape as a preset in `config/counter_rules.json`. */
export type UserCounterRule = {
  ruleId: number;
  name: string;
  sources: CounterSource[];
  effectSlots: CounterEffectSlotPreset[];
  /** Keyed by slot id (as a string). */
  voice?: CounterVoiceConfigMap;
};

export type PanelAreaRowRef = { type: "attr"; attrId: number };

export type CustomPanelGroupKind = "manual" | "seasonCultivateFactor";

export type CustomPanelGroup = {
  id: string;
  name: string;
  kind: CustomPanelGroupKind;
  /** Only manual panels containing counters alone can use rings. */
  appearance?: "text" | "ring";
  entries: InlineBuffEntry[];
  hideZeroCounters?: boolean;
  position: Point;
  scale: number;
  style: CustomPanelStyle;
};

/** A resource section's layout once defaults are filled in (`ensureResourceSections`). */
export type ResourceSectionLayout = {
  position: Point;
  scale: number;
  visible: boolean;
};

/** What a profile stores for one section: each missing field follows its
 * default (stacked position, panel scale, visible). "Reset size/position"
 * and "revert this edit" drop fields on purpose. */
export type ResourceSectionOverride = Partial<ResourceSectionLayout>;

export type BuffGroup = {
  id: string;
  name: string;
  buffIds: number[];
  monitorAll: boolean;
  position: Point;
  iconSize: number;
  columns: number;
  rows: number;
  gap: number;
  showName: boolean;
  showTime: boolean;
  showLayer: boolean;
};

export type SkillMonitorProfile = {
  id: string;
  name: string;
  enabled: boolean;
  autoHideInDailyScenes: boolean;
  selectedClass: string;
  /** Every monitored skill sits in exactly one of `skillCdRegions`. */
  monitoredSkillIds: number[];
  skillCdRegions?: SkillCdRegion[];
  /** @deprecated Single-grid layout; normalization turns it into region 1. */
  skillCdLayout?: SkillCdLayout;
  monitoredBuffIds: number[];
  monitoredBuffCategories?: BuffCategoryKey[];
  monitoredPanelAttrs: PanelAttrConfig[];
  /** Buffs shown ahead of the others, in this order, in every buff area of
   * the profile; the rest follow by id. A few picks, not a full ranking. */
  buffPriorityIds: number[];
  buffAlerts?: BuffAlertMap;
  /** Keyed by buff base id (as a string). */
  buffVoiceConfigs?: BuffVoiceConfigMap;
  /** Keyed by base skill id (as a string); cast / ready / ready-in bindings. */
  skillVoiceConfigs?: SkillVoiceConfigMap;
  /** Voice overrides for immutable counter presets, keyed by rule id. */
  presetCounterVoiceConfigs?: PresetCounterVoiceConfigMap;
  buffDisplayMode: BuffDisplayMode;
  buffGroups: BuffGroup[];
  individualMonitorAllGroup?: BuffGroup | null;
  userCounterRules?: UserCounterRule[];
  customPanelGroups?: CustomPanelGroup[];
  /** Per-resource-section layout overrides keyed by resource section key
   * (see `getResourceSectionKey`). Missing keys fall back to the legacy
   * `resourceGroup` position/scale. */
  resourceSectionLayouts?: Record<string, ResourceSectionOverride>;
  factorSlotLabels?: Record<string, string>;
  inlineBuffEntries?: InlineBuffEntry[];
  buffCoverageEntries?: BuffCoverageEntry[];
  buffCoverageStyle?: BuffCoverageStyle;
  panelAreaRowOrder?: PanelAreaRowRef[];
  /** @deprecated Legacy shared style, kept only for migrating old custom panel groups. */
  customPanelStyle?: CustomPanelStyle;
  textBuffPanelStyle?: TextBuffPanelStyle;
  shieldDetailStyle?: ShieldDetailStyle;
  resourceTextStyle?: ResourceTextStyle;
  /** Shared text style applied to overlay groups without a dedicated style
   * config (skill Cd, resource, panel attr, buff icon/duration groups). */
  overlayTextStyle?: OverlayTextStyle;
  textBuffMaxVisible: number;
  overlayPositions: OverlayPositions;
  overlaySizes: OverlaySizes;
  overlayVisibility: OverlayVisibility;
};

export function ensureBuffAliases(
  buffAliases: BuffAliasMap | null | undefined,
): BuffAliasMap {
  const next: BuffAliasMap = {};
  for (const [baseId, alias] of Object.entries(buffAliases ?? {})) {
    const trimmed = alias.trim();
    if (!trimmed) continue;
    next[baseId] = trimmed;
  }
  return next;
}

export function ensureDbmAliases(
  dbmAliases: Record<string, string> | null | undefined,
): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [id, alias] of Object.entries(dbmAliases ?? {})) {
    const trimmed = alias.trim();
    if (!trimmed) continue;
    next[id] = trimmed;
  }
  return next;
}

/** Display names of buffs everywhere: the player's names over composite
 * names. One map for every page; names are shared by all profiles. */
export function getGlobalBuffAliases(): BuffAliasMap {
  return {
    ...buffCompositeAliases(SETTINGS.skillMonitor.state.buffComposites ?? []),
    ...ensureBuffAliases(SETTINGS.skillMonitor.state.buffAliases),
  };
}

/**
 * Generates a stable, unique id for a profile/loadout record. Prefixed so
 * ids are easy to recognize when inspecting persisted JSON.
 */
export function generateProfileId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

/**
 * Deep-clones JSON-compatible settings data. Used when copying profile data
 * between the live "mirror" fields and profile slots (or when duplicating /
 * importing profiles) so the two sides never alias the same nested
 * arrays/objects. Works on $state proxies too, since `JSON.stringify` only
 * performs ordinary property reads.
 */
export function deepCloneSettings<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function omitProfileId<T extends { id: string }>(
  value: T,
): Omit<T, "id"> {
  const { id, ...rest } = value;
  void id;
  return rest;
}

export function createDefaultBuffAlertRule(): BuffAlertRule {
  return {
    thresholdSeconds: 5,
    highlightColor: "#ef4444",
    flash: true,
    flashIntervalMs: 600,
    applyToProgress: true,
  };
}

export const MIN_BUFF_ALERT_THRESHOLD_SECONDS = 0.1;
export const MAX_BUFF_ALERT_THRESHOLD_SECONDS = 60;

/** Clamps to the supported range and rounds to the overlay clock's 0.1 s. */
export function normalizeBuffAlertThresholdSeconds(seconds: number): number {
  const clamped = Math.max(
    MIN_BUFF_ALERT_THRESHOLD_SECONDS,
    Math.min(MAX_BUFF_ALERT_THRESHOLD_SECONDS, seconds),
  );
  return Math.round(clamped * 10) / 10;
}

/** Parses typed threshold text; blank or non-numeric input is `undefined`. */
export function parseBuffAlertThresholdInput(text: string): number | undefined {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  const seconds = Number(trimmed);
  return Number.isFinite(seconds)
    ? normalizeBuffAlertThresholdSeconds(seconds)
    : undefined;
}

export function ensureBuffAlerts(
  buffAlerts: BuffAlertMap | null | undefined,
): BuffAlertMap {
  const next: BuffAlertMap = {};
  for (const [baseId, rule] of Object.entries(buffAlerts ?? {})) {
    if (!rule || typeof rule !== "object") continue;
    const numericBaseId = Number(baseId);
    if (!Number.isFinite(numericBaseId)) continue;

    const thresholdSeconds = Number(rule.thresholdSeconds);
    const flashIntervalMs = Number(rule.flashIntervalMs);
    next[String(numericBaseId)] = {
      thresholdSeconds: Number.isFinite(thresholdSeconds)
        ? normalizeBuffAlertThresholdSeconds(thresholdSeconds)
        : 5,
      highlightColor: rule.highlightColor || "#ef4444",
      flash: Boolean(rule.flash),
      flashIntervalMs: Number.isFinite(flashIntervalMs)
        ? Math.max(100, flashIntervalMs)
        : 600,
      applyToProgress: rule.applyToProgress ?? true,
    };
  }
  return next;
}

function createDefaultOverlayPositions(): OverlayPositions {
  return {
    skillCdGroup: { x: 40, y: 40 },
    resourceGroup: { x: 40, y: 170 },
    textBuffPanel: { x: 360, y: 40 },
    specialBuffGroup: { x: 360, y: 220 },
    panelAttrGroup: { x: 700, y: 40 },
    customPanelGroup: { x: 700, y: 280 },
    shieldDetailGroup: { x: 40, y: 550 },
    buffCoverageGroup: { x: 360, y: 550 },
    iconBuffPositions: {},
    categoryIconPositions: {},
  };
}

function createDefaultOverlaySizes(): OverlaySizes {
  return {
    skillCdGroupScale: 1,
    resourceGroupScale: 1,
    textBuffPanelScale: 1,
    panelAttrGroupScale: 1,
    customPanelGroupScale: 1,
    shieldDetailGroupScale: 1,
    buffCoverageGroupScale: 1,
    panelAttrGap: 4,
    panelAttrFontSize: 14,
    panelAttrColumnGap: 12,
    panelAttrTextStyle: createDefaultPanelTextStyle(),
    iconBuffSizes: {},
    categoryIconSizes: {},
  };
}

export function createDefaultOverlayVisibility(): OverlayVisibility {
  return {
    showSkillCdGroup: false,
    showResourceGroup: false,
    showPanelAttrGroup: true,
    showCustomPanelGroup: true,
    showShieldDetailGroup: false,
    showBuffCoverageGroup: false,
  };
}

export function createDefaultBuffCoverageStyle(): BuffCoverageStyle {
  return {
    fontSize: 13,
    gap: 4,
    nameColor: "#e5e7eb",
    valueColor: "#6ee7b7",
    progressColor: "#34d399",
    progressOpacity: 0.4,
    showName: true,
    showRemaining: true,
    showCount: true,
    showStateDot: true,
    showProgress: true,
    ...createDefaultPanelTextStyle(),
  };
}

export function createDefaultOverlayTextStyle(): OverlayTextStyle {
  return {
    textShadowEnabled: true,
    backgroundEnabled: false,
    backgroundOpacity: 0.76,
  };
}

export function createDefaultPanelTextStyle(): PanelTextStyle {
  return { ...createDefaultOverlayTextStyle(), followBase: true };
}

/** A missing `followBase` means the panel keeps its own style. */
export function ensurePanelTextStyle(
  style: Partial<PanelTextStyle> | null | undefined,
): PanelTextStyle {
  return {
    ...ensureOverlayTextStyle(style),
    followBase: style?.followBase === true,
  };
}

export function ensureOverlayTextStyle(
  style: Partial<OverlayTextStyle> | null | undefined,
): OverlayTextStyle {
  const base = createDefaultOverlayTextStyle();
  return {
    textShadowEnabled: style?.textShadowEnabled ?? base.textShadowEnabled,
    backgroundEnabled: style?.backgroundEnabled ?? base.backgroundEnabled,
    backgroundOpacity: Math.max(
      0,
      Math.min(1, Number(style?.backgroundOpacity ?? base.backgroundOpacity)),
    ),
  };
}

export function createDefaultCustomPanelStyle(): CustomPanelStyle {
  return {
    gap: 6,
    columnGap: 12,
    fontSize: 14,
    nameColor: "#ffffff",
    valueColor: "#ffffff",
    progressColor: "#ffffff",
    progressOpacity: 0.4,
    ...createDefaultPanelTextStyle(),
    ...DEFAULT_TEXT_ROW_TRACK,
  };
}

export function createDefaultBossDbmStyle(): CustomPanelStyle {
  return {
    ...createDefaultCustomPanelStyle(),
    columnGap: 8,
    fontSize: 13,
    progressColor: "#f59e0b",
    progressOpacity: 0.38,
  };
}

export function createDefaultEntityDurationPanelStyle(): CustomPanelStyle {
  return {
    ...createDefaultCustomPanelStyle(),
    columnGap: 8,
    fontSize: 13,
  };
}

export function createDefaultMonsterSkillPanelStyle(): CustomPanelStyle {
  return {
    ...createDefaultCustomPanelStyle(),
    columnGap: 8,
    fontSize: 13,
  };
}

export function createDefaultStunPanelStyle(): CustomPanelStyle {
  return {
    ...createDefaultCustomPanelStyle(),
    columnGap: 8,
    fontSize: 13,
    progressColor: "#60a5fa",
    progressOpacity: 0.45,
  };
}

export function createDefaultHpPanelStyle(): CustomPanelStyle {
  return {
    ...createDefaultCustomPanelStyle(),
    columnGap: 8,
    fontSize: 13,
    progressColor: "#ef4444",
    progressOpacity: 0.45,
  };
}

export function createDefaultRosterPanelStyle(): RosterPanelStyle {
  return {
    ...createDefaultHpPanelStyle(),
    rowWidth: DEFAULT_ROSTER_PANEL_WIDTH,
  };
}

function createDefaultMonsterOverlayPositions(): MonsterOverlayPositions {
  return {
    monsterBuffPanel: { x: 40, y: 40 },
    teammateBuffPanel: { x: 420, y: 40 },
    teammateCdPanel: { x: 420, y: 180 },
    hatePanel: { x: 40, y: 300 },
    fantasyPanel: { x: 420, y: 300 },
    bossDbmPanel: { x: 800, y: 40 },
    stunPanel: { x: 40, y: 460 },
    hpPanel: { x: 40, y: 560 },
    entityDurationPanel: { x: 800, y: 300 },
    monsterSkillPanel: { x: 800, y: 460 },
    rosterPanel: { x: 1180, y: 40 },
  };
}

function createDefaultMonsterOverlaySizes(): MonsterOverlaySizes {
  return {
    monsterBuffPanelScale: 1,
    teammateBuffPanelScale: 1,
    teammateCdPanelScale: 1,
    hatePanelScale: 1,
    fantasyPanelScale: 1,
    bossDbmPanelScale: 1,
    stunPanelScale: 1,
    hpPanelScale: 1,
    entityDurationPanelScale: 1,
    monsterSkillPanelScale: 1,
    rosterPanelScale: 1,
  };
}

export function createDefaultMonsterOverlayVisibility(): MonsterOverlayVisibility {
  return {
    showMonsterBuffPanel: true,
    showTeammateBuffPanel: true,
    showTeammateCdPanel: false,
    showHatePanel: false,
    showFantasyPanel: false,
    showBossDbmPanel: false,
    showStunPanel: false,
    showHpPanel: false,
    showEntityDurationPanel: false,
    showMonsterSkillPanel: false,
    showRosterPanel: false,
  };
}

export function createDefaultTeammateCdSlotLayout(): TeammateCdSlotLayout {
  return {
    detailScalePercent: 100,
    iconSize: 50,
    iconGap: 2,
    previewKind: "five",
    showSpec: true,
    five: { side: "left", firstIconGap: 0, nudge: { x: 0, y: 0 } },
    twenty: {
      leftSide: "left",
      rightSide: "right",
      leftFirstIconGap: 2,
      rightFirstIconGap: 0,
      nudge: { x: 0, y: 0 },
    },
  };
}

export function createDefaultTeammateCdPanelStyle(): TeammateCdPanelStyle {
  return {
    displayMode: "slots",
    slots: createDefaultTeammateCdSlotLayout(),
    iconSize: 50,
    iconGap: 2,
    rowGap: 4,
    nameColumnWidth: 96,
    fontSize: 13,
    nameColor: "#ffffff",
    deadNameColor: "#ef4444",
    deadRowPlacement: "last",
    showClassIcon: true,
    ...createDefaultPanelTextStyle(),
  };
}

function clampRounded(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  const numeric = Number(value);
  return Math.max(
    min,
    Math.min(max, Math.round(Number.isFinite(numeric) ? numeric : fallback)),
  );
}

export const TEAMMATE_DETAIL_SCALE = { min: 70, max: 150, step: 5 } as const;

/** Inclusive `[min, max]` values for slot sizes and distances in game UI units. */
export const TEAMMATE_CD_SLOT_LIMITS = {
  iconSize: [12, 72],
  iconGap: [0, 24],
  firstIconGap: [0, 128],
} as const satisfies Record<string, readonly [number, number]>;

/** How far the grid may be fine-tuned off the team panel, game UI units. */
export const TEAMMATE_CD_SLOT_NUDGE_LIMIT = 1000;

function clampSlotField(
  key: keyof typeof TEAMMATE_CD_SLOT_LIMITS,
  value: unknown,
  fallback: number,
): number {
  const [min, max] = TEAMMATE_CD_SLOT_LIMITS[key];
  return clampRounded(value, fallback, min, max);
}

function ensureSlotSide(
  value: unknown,
  fallback: TeammateCdSlotSide,
): TeammateCdSlotSide {
  return (TEAMMATE_CD_SLOT_SIDES as readonly unknown[]).includes(value)
    ? (value as TeammateCdSlotSide)
    : fallback;
}

export function isTeammateCdSlotKind(
  value: unknown,
): value is TeammateCdSlotKind {
  return (TEAMMATE_CD_SLOT_KINDS as readonly unknown[]).includes(value);
}

/** A grid offset in game UI units: two decimals, within the limit. */
export function ensureSlotNudge(
  value: Partial<Point> | null | undefined,
): Point {
  const axis = (raw: unknown) => {
    const numeric = Number(raw);
    if (!Number.isFinite(numeric)) return 0;
    const limit = TEAMMATE_CD_SLOT_NUDGE_LIMIT;
    return Math.round(Math.max(-limit, Math.min(limit, numeric)) * 100) / 100;
  };
  return { x: axis(value?.x), y: axis(value?.y) };
}

export function ensureTeammateCdSlotLayout(
  layout:
    | (Partial<Omit<TeammateCdSlotLayout, "five" | "twenty">> & {
        five?: Partial<TeammateCdFiveSlots>;
        twenty?: Partial<TeammateCdTwentySlots>;
      })
    | null
    | undefined,
): TeammateCdSlotLayout {
  const base = createDefaultTeammateCdSlotLayout();
  const five = layout?.five;
  const twenty = layout?.twenty;
  const iconGap = clampSlotField("iconGap", layout?.iconGap, base.iconGap);
  const { min, max, step } = TEAMMATE_DETAIL_SCALE;
  const percent = clampRounded(
    layout?.detailScalePercent,
    base.detailScalePercent,
    min,
    max,
  );
  return {
    detailScalePercent: Math.round(percent / step) * step,
    iconSize: clampSlotField("iconSize", layout?.iconSize, base.iconSize),
    iconGap,
    previewKind: isTeammateCdSlotKind(layout?.previewKind)
      ? layout.previewKind
      : base.previewKind,
    showSpec: layout?.showSpec ?? base.showSpec,
    five: {
      side: ensureSlotSide(five?.side, base.five.side),
      firstIconGap: clampSlotField(
        "firstIconGap",
        five?.firstIconGap,
        base.five.firstIconGap,
      ),
      nudge: ensureSlotNudge(five?.nudge),
    },
    twenty: {
      leftSide: ensureSlotSide(twenty?.leftSide, base.twenty.leftSide),
      rightSide: ensureSlotSide(twenty?.rightSide, base.twenty.rightSide),
      // Older grids used iconGap for the first icon as well. Preserve that
      // distance for the left column when upgrading an existing layout.
      leftFirstIconGap: clampSlotField(
        "firstIconGap",
        twenty?.leftFirstIconGap,
        layout?.iconGap === undefined ? base.twenty.leftFirstIconGap : iconGap,
      ),
      rightFirstIconGap: clampSlotField(
        "firstIconGap",
        twenty?.rightFirstIconGap,
        base.twenty.rightFirstIconGap,
      ),
      nudge: ensureSlotNudge(twenty?.nudge),
    },
  };
}

export function ensureTeammateCdPanelStyle(
  style:
    | (Partial<Omit<TeammateCdPanelStyle, "slots">> & {
        slots?: Parameters<typeof ensureTeammateCdSlotLayout>[0];
      })
    | null
    | undefined,
): TeammateCdPanelStyle {
  const base = createDefaultTeammateCdPanelStyle();
  const placement = style?.deadRowPlacement;
  const displayMode = style?.displayMode;
  return {
    displayMode: (TEAMMATE_CD_DISPLAY_MODES as readonly unknown[]).includes(
      displayMode,
    )
      ? (displayMode as TeammateCdDisplayMode)
      : base.displayMode,
    slots: ensureTeammateCdSlotLayout(style?.slots),
    iconSize: clampRounded(style?.iconSize, base.iconSize, 20, 72),
    iconGap: clampRounded(style?.iconGap, base.iconGap, 0, 24),
    rowGap: clampRounded(style?.rowGap, base.rowGap, 0, 24),
    nameColumnWidth: clampRounded(
      style?.nameColumnWidth,
      base.nameColumnWidth,
      0,
      240,
    ),
    fontSize: clampRounded(style?.fontSize, base.fontSize, 10, 28),
    nameColor: style?.nameColor ?? base.nameColor,
    deadNameColor: style?.deadNameColor ?? base.deadNameColor,
    deadRowPlacement: isTeammateDeadRowPlacement(placement)
      ? placement
      : base.deadRowPlacement,
    showClassIcon: style?.showClassIcon ?? base.showClassIcon,
    ...ensurePanelTextStyle(style),
  };
}

/** The 20 duty skills, shared by every class (each learns some of them). */
export const DUTY_SKILL_IDS: ReadonlySet<number> = new Set(
  (dutySkillsRaw as { skillId: number }[]).map((skill) => skill.skillId),
);

function uniqueSkillIds(ids: readonly unknown[]): number[] {
  return [
    ...new Set(
      ids.filter(
        (id): id is number =>
          typeof id === "number" && Number.isInteger(id) && id > 0,
      ),
    ),
  ];
}

/**
 * Drops malformed entries, duplicate skill ids (first wins) and duty skills,
 * which `teammateCdDutySkills` holds for every class.
 */
export function normalizeTeammateCdSkills(
  value: TeammateCdSkillMap | null | undefined,
): TeammateCdSkillMap {
  const result: TeammateCdSkillMap = {};
  for (const [classKey, ids] of Object.entries(value ?? {})) {
    if (!Array.isArray(ids)) continue;
    const unique = uniqueSkillIds(ids).filter((id) => !DUTY_SKILL_IDS.has(id));
    if (unique.length > 0) result[classKey] = unique;
  }
  return result;
}

/** Duty skills shown for every class that can learn them, in order. */
export function normalizeTeammateCdDutySkills(
  value: readonly number[] | null | undefined,
): number[] {
  return Array.isArray(value)
    ? uniqueSkillIds(value).filter((id) => DUTY_SKILL_IDS.has(id))
    : [];
}

/**
 * Schema v11: duty skills were picked per class and are now chosen once for
 * every class. Moves the ones any class picked, in first-seen order, from
 * the class lists to `teammateCdDutySkills`. Running it again changes
 * nothing.
 */
export function adoptTeammateDutySkills(profile: {
  teammateCdSkills?: TeammateCdSkillMap | undefined;
  teammateCdDutySkills?: number[] | undefined;
}): void {
  const picked = Object.values(profile.teammateCdSkills ?? {}).flatMap((ids) =>
    Array.isArray(ids) ? ids : [],
  );
  profile.teammateCdDutySkills = normalizeTeammateCdDutySkills([
    ...(profile.teammateCdDutySkills ?? []),
    ...picked,
  ]);
  profile.teammateCdSkills = normalizeTeammateCdSkills(
    profile.teammateCdSkills,
  );
}

export function createDefaultTeammatePanelStyle(): TeammatePanelStyle {
  return {
    ...createDefaultCustomPanelStyle(),
    layoutMode: "matrix",
    rowHeight: 22,
    nameColumnWidth: 128,
    buffColumnWidth: 72,
    deadNameColor: "#ef4444",
    deadRowPlacement: "last",
    preciseTimer: false,
  };
}

export function isTeammateDeadRowPlacement(
  value: unknown,
): value is TeammateDeadRowPlacement {
  return (TEAMMATE_DEAD_ROW_PLACEMENTS as readonly unknown[]).includes(value);
}

export function ensureTeammatePanelStyle(
  style: Partial<TeammatePanelStyle> | CustomPanelStyle | null | undefined,
): TeammatePanelStyle {
  const base = createDefaultTeammatePanelStyle();
  return {
    layoutMode:
      style && "layoutMode" in style && style.layoutMode === "compact"
        ? "compact"
        : base.layoutMode,
    gap: Math.max(0, Math.min(24, Math.round(style?.gap ?? base.gap))),
    columnGap: Math.max(
      0,
      Math.min(240, Math.round(style?.columnGap ?? base.columnGap)),
    ),
    fontSize: Math.max(
      10,
      Math.min(28, Math.round(style?.fontSize ?? base.fontSize)),
    ),
    nameColor: style?.nameColor ?? base.nameColor,
    valueColor: style?.valueColor ?? base.valueColor,
    progressColor: style?.progressColor ?? base.progressColor,
    progressOpacity: Math.max(
      0,
      Math.min(1, Number(style?.progressOpacity ?? base.progressOpacity)),
    ),
    ...ensurePanelTextStyle(style),
    ...ensureTextRowTrack(style),
    rowHeight: Math.max(
      16,
      Math.min(
        48,
        Math.round(
          style && "rowHeight" in style
            ? (style.rowHeight ?? base.rowHeight)
            : base.rowHeight,
        ),
      ),
    ),
    nameColumnWidth: Math.max(
      32,
      Math.min(
        240,
        Math.round(
          style && "nameColumnWidth" in style
            ? (style.nameColumnWidth ?? base.nameColumnWidth)
            : base.nameColumnWidth,
        ),
      ),
    ),
    buffColumnWidth: Math.max(
      36,
      Math.min(
        140,
        Math.round(
          style && "buffColumnWidth" in style
            ? (style.buffColumnWidth ?? base.buffColumnWidth)
            : base.buffColumnWidth,
        ),
      ),
    ),
    deadNameColor:
      (style && "deadNameColor" in style ? style.deadNameColor : undefined) ||
      base.deadNameColor,
    deadRowPlacement:
      style &&
      "deadRowPlacement" in style &&
      isTeammateDeadRowPlacement(style.deadRowPlacement)
        ? style.deadRowPlacement
        : base.deadRowPlacement,
    preciseTimer:
      style && "preciseTimer" in style
        ? style.preciseTimer === true
        : base.preciseTimer,
  };
}

function createDefaultTextBuffPanelStyle(): TextBuffPanelStyle {
  return {
    displayMode: "modern",
    ...createDefaultCustomPanelStyle(),
  };
}

export function createDefaultBuffContent(
  name = "",
  index = 1,
): BuffGroupContent {
  return {
    id: `group_${Date.now()}_${index}`,
    name,
    buffIds: [],
    monitorAll: false,
    columns: 6,
    rows: 3,
    gap: 6,
    showName: true,
    showTime: true,
    showLayer: true,
  };
}

export function createDefaultBuffGroup(name = "", index = 1): BuffGroup {
  return {
    ...createDefaultBuffContent(name, index),
    position: { x: 40 + (index - 1) * 40, y: 310 + (index - 1) * 40 },
    iconSize: 44,
  };
}

export function createDefaultCustomPanelContent(
  name = "",
  index = 1,
  kind: CustomPanelGroupKind = "manual",
): CustomPanelContent {
  return {
    id: `custom_panel_group_${Date.now()}_${index}`,
    name,
    kind,
    appearance: "text",
    entries: [],
    hideZeroCounters: false,
    style: createDefaultCustomPanelStyle(),
  };
}

export function createDefaultCustomPanelGroup(
  name = "",
  index = 1,
  kind: CustomPanelGroupKind = "manual",
): CustomPanelGroup {
  return {
    ...createDefaultCustomPanelContent(name, index, kind),
    position: { x: 700 + (index - 1) * 40, y: 280 + (index - 1) * 40 },
    scale: 1,
  };
}

export function createDefaultSkillMonitorProfile(
  name = "",
  classKey = "wind_knight",
): SkillMonitorProfile {
  return {
    id: generateProfileId("skill"),
    name,
    enabled: false,
    autoHideInDailyScenes: false,
    selectedClass: classKey,
    monitoredSkillIds: [],
    skillCdRegions: [createDefaultSkillCdRegion()],
    monitoredBuffIds: [],
    monitoredBuffCategories: [],
    monitoredPanelAttrs: AVAILABLE_PANEL_ATTRS.map((item) => ({
      ...item,
      label: String(item.attrId),
    })),
    buffPriorityIds: [],
    buffAlerts: {},
    buffVoiceConfigs: {},
    skillVoiceConfigs: {},
    presetCounterVoiceConfigs: {},
    buffDisplayMode: "individual",
    buffGroups: [],
    individualMonitorAllGroup: null,
    userCounterRules: [],
    customPanelGroups: [],
    factorSlotLabels: {},
    inlineBuffEntries: [],
    buffCoverageEntries: [],
    buffCoverageStyle: createDefaultBuffCoverageStyle(),
    panelAreaRowOrder: [],
    textBuffPanelStyle: createDefaultTextBuffPanelStyle(),
    overlayTextStyle: createDefaultOverlayTextStyle(),
    textBuffMaxVisible: 10,
    overlayPositions: createDefaultOverlayPositions(),
    overlaySizes: createDefaultOverlaySizes(),
    overlayVisibility: createDefaultOverlayVisibility(),
  };
}

export function createDefaultMonsterMonitorConfig(): MonsterMonitorConfig {
  return {
    enabled: false,
    autoHideInDailyScenes: false,
    hateListMaxDisplay: 5,
    monsterBuffPanels: [
      createMonsterBuffPanel(createDefaultCustomPanelStyle()),
    ],
    selfAppliedMonitorAll: false,
    teammateBuffIds: [],
    teammateBuffCategories: [],
    teammateBuffColumnOrder: [],
    teammateBuffColumnStyles: {},
    fantasyWhitelistSkillIds: [],
    fantasyAliases: {},
    dbmAliases: {},
    dbmVoiceConfigs: {},
    monsterBuffVoiceConfigs: {},
    entityVoiceConfigs: {},
    monsterSkillVoiceConfigs: {},
    rosterSkillVoiceConfigs: {},
    teammateFantasyVoiceConfigs: {},
    fantasyShowAll: false,
    buffPriorityIds: [],
    buffAlerts: {},
    overlayPositions: createDefaultMonsterOverlayPositions(),
    overlaySizes: createDefaultMonsterOverlaySizes(),
    overlayVisibility: createDefaultMonsterOverlayVisibility(),
    panelStyle: createDefaultCustomPanelStyle(),
    teammatePanelStyle: createDefaultTeammatePanelStyle(),
    teammateCdSkills: {},
    teammateCdDutySkills: [],
    teammateCdShowFantasies: false,
    teammateCdPanelStyle: createDefaultTeammateCdPanelStyle(),
    hatePanelStyle: createDefaultCustomPanelStyle(),
    fantasyPanelStyle: createDefaultCustomPanelStyle(),
    bossDbmPanelStyle: createDefaultBossDbmStyle(),
    stunPanelStyle: createDefaultStunPanelStyle(),
    hpPanelStyle: createDefaultHpPanelStyle(),
    entityDurationEntries: [],
    entityDurationPanelStyle: createDefaultEntityDurationPanelStyle(),
    entityDurationMonitorAll: false,
    monsterSkillMonitorAll: false,
    monsterSkillEntries: [],
    monsterSkillPanelStyle: createDefaultMonsterSkillPanelStyle(),
    roster: createDefaultMonsterRosterOptions(),
    rosterSkillEntries: [],
    rosterPanelStyle: createDefaultRosterPanelStyle(),
    hudTextStyle: createDefaultOverlayTextStyle(),
  };
}

/**
 * What a monster-monitor profile stores: all of `MonsterMonitorConfig`.
 * Buff names are global (`SkillMonitorState.buffAliases`). The on/off switch
 * and daily-scene auto-hide are per-profile so they travel with exported
 * loadouts.
 */
export type MonsterMonitorProfileData = MonsterMonitorConfig;

export type MonsterMonitorProfile = MonsterMonitorProfileData & {
  id: string;
  name: string;
};

/**
 * Persisted shape of the `monsterMonitor` store. The profile-data fields
 * (inherited from `MonsterMonitorConfig`) act as a "mirror": they always
 * hold a live working copy of whichever profile in `profiles` matches
 * `mirroredProfileId`, so every existing consumer of
 * `SETTINGS.monsterMonitor.state.<field>` keeps working unchanged. Switching
 * profiles (see `monster-monitor-profile.svelte.ts`) flushes the mirror into
 * its previous slot, then copies the newly-selected profile into the mirror.
 */
export type MonsterMonitorState = MonsterMonitorConfig & {
  /** Id of the profile currently materialized into the mirror fields above. */
  mirroredProfileId: string;
  profiles: MonsterMonitorProfile[];
  /** Monster template ids the player hid from the battle roster, on top of
   * the hidden developer presets. Global: shared by every profile, never
   * exported with loadouts. */
  rosterBlockedMonsterIds?: number[];
};

export type SkillMonitorState = {
  /** Player-chosen buff names, shared by both monitor pages and every
   * profile; never exported with loadouts. */
  buffAliases: BuffAliasMap;
  /** Player-customized buff icons (base id -> file name). Global; never
   * exported with loadouts, same as `buffAliases`. */
  buffIconOverrides: BuffIconOverrideMap;
  /** Composite buffs, referenced from profiles by their negative ids.
   * Global; never exported with loadouts, same as `buffAliases`. */
  buffComposites: BuffComposite[];
  /** Shared text-panel styles, followed by panels of both monitor pages
   * (`rowStyleId`). Global; a shared loadout carries the values instead. */
  rowStyles: RowStyle[];
  profiles: SkillMonitorProfile[];
};

/** Field names that belong to a monster-monitor profile (mirror <-> profile sync). */
export const MONSTER_PROFILE_FIELD_KEYS = [
  "enabled",
  "autoHideInDailyScenes",
  "hateListMaxDisplay",
  "monsterBuffPanels",
  "selfAppliedMonitorAll",
  "teammateBuffIds",
  "teammateBuffCategories",
  "teammateBuffColumnOrder",
  "teammateBuffColumnStyles",
  "fantasyWhitelistSkillIds",
  "fantasyAliases",
  "dbmAliases",
  "dbmVoiceConfigs",
  "monsterBuffVoiceConfigs",
  "entityVoiceConfigs",
  "monsterSkillVoiceConfigs",
  "rosterSkillVoiceConfigs",
  "teammateFantasyVoiceConfigs",
  "fantasyShowAll",
  "buffPriorityIds",
  "buffAlerts",
  "overlayPositions",
  "overlaySizes",
  "overlayVisibility",
  "panelStyle",
  "teammatePanelStyle",
  "teammateCdSkills",
  "teammateCdDutySkills",
  "teammateCdShowFantasies",
  "teammateCdPanelStyle",
  "hatePanelStyle",
  "fantasyPanelStyle",
  "bossDbmPanelStyle",
  "stunPanelStyle",
  "hpPanelStyle",
  "entityDurationEntries",
  "entityDurationPanelStyle",
  "entityDurationMonitorAll",
  "monsterSkillMonitorAll",
  "monsterSkillEntries",
  "monsterSkillPanelStyle",
  "roster",
  "rosterSkillEntries",
  "rosterPanelStyle",
  "hudTextStyle",
] as const satisfies readonly (keyof MonsterMonitorProfileData)[];

// Compile-time exhaustiveness guard: if a field is added to
// `MonsterMonitorConfig` (and thus to `MonsterMonitorProfileData`) without
// being listed in `MONSTER_PROFILE_FIELD_KEYS` above, this stops compiling.
// Without it, a forgotten field would silently behave as a global setting.
type MissingMonsterProfileFieldKeys = Exclude<
  keyof MonsterMonitorProfileData,
  (typeof MONSTER_PROFILE_FIELD_KEYS)[number]
>;
const _monsterProfileFieldKeysExhaustive: Record<
  MissingMonsterProfileFieldKeys,
  never
> = {};
void _monsterProfileFieldKeysExhaustive;

/**
 * The default HUD color scheme on a skill profile's panels. Used for
 * profiles created from now on; `createDefaultSkillMonitorProfile` stays
 * neutral because it back-fills keys missing from existing profiles.
 */
export function withReferenceHudColors(
  profile: SkillMonitorProfile,
): SkillMonitorProfile {
  const applied = applySchemeToSkillStyles(
    {
      textBuffPanelStyle:
        profile.textBuffPanelStyle ?? createDefaultTextBuffPanelStyle(),
      buffCoverageStyle:
        profile.buffCoverageStyle ?? createDefaultBuffCoverageStyle(),
      customPanelGroups: profile.customPanelGroups ?? [],
    },
    getHudColorScheme(DEFAULT_HUD_COLOR_SCHEME_ID),
  );
  return {
    ...profile,
    textBuffPanelStyle: applied.textBuffPanelStyle,
    buffCoverageStyle: applied.buffCoverageStyle,
    customPanelGroups: applied.customPanelGroups,
  };
}

/** The monster-monitor counterpart of `withReferenceHudColors`. */
export function withReferenceMonsterHudColors<T extends MonsterSchemeStyles>(
  target: T,
): T {
  return {
    ...target,
    ...applySchemeToMonsterStyles(
      target,
      getHudColorScheme(DEFAULT_HUD_COLOR_SCHEME_ID),
    ),
  };
}

/** A new skill profile, on the default HUD color scheme. */
export function createReferenceSkillMonitorProfile(
  name = "",
  classKey?: string,
): SkillMonitorProfile {
  return withReferenceHudColors(
    createDefaultSkillMonitorProfile(name, classKey),
  );
}

/** A new monster profile, on the default HUD color scheme. */
export function createReferenceMonsterMonitorProfile(
  name = "",
): MonsterMonitorProfile {
  return withReferenceMonsterHudColors(
    createDefaultMonsterMonitorProfile(name),
  );
}

export function createDefaultMonsterMonitorProfile(
  name = "",
): MonsterMonitorProfile {
  return {
    ...createDefaultMonsterMonitorConfig(),
    id: generateProfileId("monster"),
    name,
  };
}

export function extractMonsterProfileData(
  state: MonsterMonitorProfileData,
): MonsterMonitorProfileData;
export function extractMonsterProfileData(
  state: MonsterDataContent,
): MonsterDataContent;
export function extractMonsterProfileData(
  state: MonsterDataContent,
): MonsterDataContent {
  const result = {} as MonsterDataContent;
  for (const key of MONSTER_PROFILE_FIELD_KEYS) {
    if (Object.hasOwn(state, key))
      Reflect.set(result, key, Reflect.get(state, key));
  }
  // Deep-clone so the mirror and the profile slots never share nested
  // arrays/objects (JSON-safe: settings are persisted as JSON anyway, and
  // this also unwraps any $state proxies).
  return deepCloneSettings(result);
}

export function createDefaultMonsterMonitorState(): MonsterMonitorState {
  const profile = createDefaultMonsterMonitorProfile();
  const { id, name, ...profileData } = profile;
  void id;
  void name;
  return {
    ...profileData,
    mirroredProfileId: profile.id,
    profiles: [profile],
    rosterBlockedMonsterIds: [],
  };
}

export type Loadout = {
  id: string;
  name: string;
  skillProfileId: string;
  monsterProfileId: string;
  liveProfileId: string;
  /** Skill damage HUD profile (`monitoring.skillDamage.profiles`). */
  damageProfileId: string;
  /** True only for the untouched system-created first-run placeholder. */
  starterPlaceholder: boolean;
  /**
   * Talent branch (`TalentStageTable` cfg id) this loadout is bound to. When
   * spec auto-switch is enabled, entering this spec switches to this loadout.
   * At most one loadout may hold a given cfg id; `null` means unbound.
   */
  linkedTalentStageCfgId: number | null;
};

export type LoadoutsState = {
  /** Persisted together with the one-time HUD coordinate conversion. */
  layoutCoordinates?: "window" | "monitor";
  layoutsById: Record<string, LoadoutLayout>;
  /** Unassigned v14 dynamic panels, consumed on first binding. */
  pendingLayouts?: Record<string, Panels>;
  activeId: string;
  items: Loadout[];
  /** Whether the new-user "pick a starter preset" prompt has been shown/dismissed. */
  firstRunPromptDismissed: boolean;
  /** Automatically switch loadouts when the detected talent spec changes. */
  autoSwitchBySpec: boolean;
};

export function createDefaultLoadoutsState(): LoadoutsState {
  return {
    layoutsById: {},
    activeId: "",
    items: [],
    firstRunPromptDismissed: false,
    autoSwitchBySpec: true,
  };
}

export type LiveMeterColumnOrderState = {
  dpsPlayers: { order: string[] };
  dpsSkills: { order: string[] };
  healPlayers: { order: string[] };
  healSkills: { order: string[] };
  tankedPlayers: { order: string[] };
  tankedSkills: { order: string[] };
  deathReplay: { order: string[] };
};

export type LiveMeterSortingState = {
  dpsPlayers: { sortKey: string; sortDesc: boolean };
  dpsSkills: { sortKey: string; sortDesc: boolean };
  healPlayers: { sortKey: string; sortDesc: boolean };
  healSkills: { sortKey: string; sortDesc: boolean };
  tankedPlayers: { sortKey: string; sortDesc: boolean };
  tankedSkills: { sortKey: string; sortDesc: boolean };
};

/**
 * The subset of live-meter settings that varies per loadout. The live-meter
 * profile is "mirrored" onto the individual live RuneStores (see
 * `live-meter-profile.svelte.ts`) so every existing consumer of
 * `SETTINGS.live.*.state.*` keeps working unchanged; only switching loadouts
 * needs to go through the mirror module.
 */
export type LiveMeterProfileData = {
  general: typeof DEFAULT_SETTINGS.live.general;
  /** History display settings mirrored with the active DPS profile. */
  history: HistorySettings;
  /** Per-table user overrides for live/history DPS column headers. */
  columnLabels: DpsColumnLabels;
  dpsPlayers: typeof DEFAULT_SETTINGS.live.dpsPlayers;
  dpsSkillBreakdown: typeof DEFAULT_SETTINGS.live.dpsSkillBreakdown;
  healPlayers: typeof DEFAULT_SETTINGS.live.healPlayers;
  healSkillBreakdown: typeof DEFAULT_SETTINGS.live.healSkillBreakdown;
  tankedPlayers: typeof DEFAULT_SETTINGS.live.tankedPlayers;
  tankedSkillBreakdown: typeof DEFAULT_SETTINGS.live.tankedSkillBreakdown;
  deathReplay: typeof DEFAULT_SETTINGS.live.deathReplay;
  tableCustomization: typeof DEFAULT_SETTINGS.live.tableCustomization;
  headerCustomization: typeof DEFAULT_SETTINGS.live.headerCustomization;
  columnOrder: LiveMeterColumnOrderState;
  sorting: LiveMeterSortingState;
  /** Challenge watch forbidden-damage groups — travels with the loadout. */
  challengeWatch: ChallengeWatchState;
  /** Live theme colors + class/spec colors — travels with the loadout. */
  appearance: LiveAppearance;
};

export type LiveMeterProfile = LiveMeterProfileData & {
  id: string;
  name: string;
};

export type LiveMeterState = {
  /** Id of the profile currently materialized into the live RuneStores. */
  mirroredProfileId: string;
  profiles: LiveMeterProfile[];
};

export function createDefaultLiveMeterProfileData(): LiveMeterProfileData {
  return {
    general: { ...DEFAULT_GENERAL_SETTINGS },
    history: createDefaultHistorySettings(),
    columnLabels: createDefaultDpsColumnLabels(),
    dpsPlayers: { ...DEFAULT_STATS },
    dpsSkillBreakdown: { ...DEFAULT_STATS },
    healPlayers: { ...DEFAULT_STATS },
    healSkillBreakdown: { ...DEFAULT_STATS },
    tankedPlayers: { ...DEFAULT_LIVE_TANKED_PLAYER_STATS },
    tankedSkillBreakdown: { ...DEFAULT_LIVE_TANKED_SKILL_STATS },
    deathReplay: { ...DEFAULT_DEATH_REPLAY_COLUMNS },
    tableCustomization: { ...DEFAULT_LIVE_TABLE_SETTINGS },
    headerCustomization: {
      windowPadding: 12,
      headerPadding: 8,
      headerCustomLayout: cloneHeaderCustomLayout() as HeaderCustomLayout,
      showTimer: true,
      showActiveTimer: false,
      showSceneName: true,
      showResetButton: true,
      showPauseButton: true,
      showHistoryButton: false,
      showBossOnlyButton: true,
      showSettingsButton: true,
      showMinimizeButton: true,
      showHeaderControl: true,
      showTotalDamage: true,
      showTotalDps: true,
      showBossHealth: true,
      showNavigationTabs: true,
      showDeathTab: false,
      timerLabelFontSize: 12,
      timerFontSize: 18,
      activeTimerFontSize: 18,
      sceneNameFontSize: 14,
      /** Every header button (icon size / padding, px at 100%). */
      controlButtonSize: 20,
      controlButtonPadding: 8,
      /** Overall size of the header's text and buttons, in percent. */
      headerScale: 100,
      totalDamageLabelFontSize: 14,
      totalDamageValueFontSize: 18,
      totalDpsLabelFontSize: 14,
      totalDpsValueFontSize: 18,
      bossHealthLayout: "vertical" as "vertical" | "horizontal",
      bossHealthLabelFontSize: 14,
      bossHealthNameFontSize: 14,
      bossHealthValueFontSize: 14,
      bossHealthPercentFontSize: 14,
      navTabFontSize: 11,
      navTabPaddingX: 14,
      navTabPaddingY: 6,
    },
    columnOrder: {
      dpsPlayers: { order: [...DEFAULT_DPS_PLAYER_COLUMN_ORDER] },
      dpsSkills: { order: [...DEFAULT_DPS_SKILL_COLUMN_ORDER] },
      healPlayers: { order: [...DEFAULT_HEAL_PLAYER_COLUMN_ORDER] },
      healSkills: { order: [...DEFAULT_HEAL_SKILL_COLUMN_ORDER] },
      tankedPlayers: { order: [...DEFAULT_TANKED_PLAYER_COLUMN_ORDER] },
      tankedSkills: { order: [...DEFAULT_TANKED_SKILL_COLUMN_ORDER] },
      deathReplay: { order: [...DEFAULT_DEATH_REPLAY_COLUMN_ORDER] },
    },
    sorting: {
      dpsPlayers: { ...DEFAULT_LIVE_SORT_SETTINGS.dpsPlayers },
      dpsSkills: { ...DEFAULT_LIVE_SORT_SETTINGS.dpsSkills },
      healPlayers: { ...DEFAULT_LIVE_SORT_SETTINGS.healPlayers },
      healSkills: { ...DEFAULT_LIVE_SORT_SETTINGS.healSkills },
      tankedPlayers: { ...DEFAULT_LIVE_SORT_SETTINGS.tankedPlayers },
      tankedSkills: { ...DEFAULT_LIVE_SORT_SETTINGS.tankedSkills },
    },
    challengeWatch: createDefaultChallengeWatchState(),
    appearance: createDefaultLiveAppearance(),
  };
}

/**
 * The curated live-meter look every *new* profile starts from (fresh
 * install, "new profile", "new loadout", the built-in presets, and the
 * themes page's one-click reference action).
 *
 * Kept separate from `createDefaultLiveMeterProfileData` on purpose: that
 * one also backfills keys missing from existing profiles on every startup,
 * and must stay neutral so an old dark profile never receives light-theme
 * text colors for a key it happens to lack.
 */
export function createReferenceLiveMeterProfileData(): LiveMeterProfileData {
  const base = createDefaultLiveMeterProfileData();
  const { appearance, history, sorting } = base;
  return {
    ...base,
    general: {
      ...base.general,
      showYourName: "Show Your Name - Spec",
      showOthersName: "Show Others' Name - Spec",
      showYourSeasonStrength: true,
      showOthersSeasonStrength: true,
      showFantasyCastIcons: true,
      relativeToTopHealSkill: false,
      shortenAbilityScore: false,
      abbreviationStyle: "cn",
      abbreviatedDecimalPlaces: 2,
    },
    history: {
      ...history,
      general: {
        ...history.general,
        showYourSeasonStrength: true,
        showOthersSeasonStrength: true,
        showFantasyCastIcons: true,
      },
      dpsSkillBreakdown: {
        ...history.dpsSkillBreakdown,
        critRate: true,
        critDmgRate: true,
        luckyRate: true,
        luckyDmgRate: true,
        hits: true,
        maxDmg: true,
      },
    },
    dpsPlayers: {
      ...base.dpsPlayers,
      tdps: true,
      critDmgRate: false,
      luckyRate: true,
    },
    dpsSkillBreakdown: {
      ...base.dpsSkillBreakdown,
      dps: false,
      luckyRate: true,
      luckyDmgRate: true,
      hits: true,
      maxDmg: true,
    },
    healPlayers: { ...base.healPlayers, hitsPerMinute: true },
    healSkillBreakdown: {
      ...base.healSkillBreakdown,
      hits: true,
      avgDmg: true,
      maxDmg: true,
      minDmg: true,
    },
    tankedPlayers: {
      ...base.tankedPlayers,
      critRate: false,
      critDmgRate: false,
      blockRate: true,
      luckyBlockRate: true,
    },
    tankedSkillBreakdown: {
      ...base.tankedSkillBreakdown,
      blockRate: true,
      luckyBlockRate: true,
      avgDmg: true,
      maxDmg: true,
      minDmg: true,
    },
    tableCustomization: {
      ...base.tableCustomization,
      compactMode: true,
      compactDpsKey: "tdps",
      playerRowHeight: 22,
      playerFontSize: 11,
      tableHeaderHeight: 27,
      tableHeaderFontSize: 12,
      tableHeaderTextColor: "#24248f",
      rowGlowOpacity: 0.5,
      skillRowGlowOpacity: 0.5,
    },
    headerCustomization: {
      ...base.headerCustomization,
      showHistoryButton: true,
      showDeathTab: true,
      timerLabelFontSize: 11,
      timerFontSize: 14,
      controlButtonSize: 14,
      controlButtonPadding: 2,
      totalDamageLabelFontSize: 11,
      totalDamageValueFontSize: 13,
      totalDpsLabelFontSize: 11,
      totalDpsValueFontSize: 13,
      bossHealthLayout: "horizontal",
      bossHealthLabelFontSize: 10,
      bossHealthNameFontSize: 12,
      bossHealthValueFontSize: 12,
      bossHealthPercentFontSize: 12,
      navTabFontSize: 10,
      navTabPaddingX: 8,
      navTabPaddingY: 3,
    },
    sorting: {
      ...sorting,
      healPlayers: { sortKey: "dmgPct", sortDesc: true },
    },
    appearance: {
      ...appearance,
      themeColors: {
        ...appearance.themeColors,
        ...COLOR_PRESETS["green"]!.vars,
        backgroundMain: "rgba(173, 210, 178, 1)",
        backgroundLive: "rgba(222, 241, 225, 0.73)",
        surface: "rgba(227, 244, 230, 0.38)",
      },
    },
  };
}

/** Per-button size keys replaced by `controlButtonSize` / `controlButtonPadding`. */
export const LEGACY_HEADER_BUTTON_KEYS = [
  "resetButtonSize",
  "resetButtonPadding",
  "pauseButtonSize",
  "pauseButtonPadding",
  "headerControlSize",
  "headerControlPadding",
  "bossOnlyButtonSize",
  "bossOnlyButtonPadding",
  "settingsButtonSize",
  "settingsButtonPadding",
  "minimizeButtonSize",
  "minimizeButtonPadding",
  "historyButtonSize",
  "historyButtonPadding",
] as const;

/** Header keys no longer stored: the button sizes and the layout mode. */
export const LEGACY_HEADER_KEYS = [
  ...LEGACY_HEADER_BUTTON_KEYS,
  "headerLayoutMode",
] as const;

type LegacyHeaderKeys = Partial<
  Record<(typeof LEGACY_HEADER_BUTTON_KEYS)[number], number>
> & {
  /** "classic" was the fixed two-row header; "custom" the row layout. */
  headerLayoutMode?: string;
};

/**
 * Fills defaults and folds the legacy keys: the old per-button sizes into
 * the shared button size (every shipped look used one size for all visible
 * buttons; the reset button's, then the pause button's, wins), and the
 * removed classic header into the default row layout.
 */
export function mergeLiveHeaderCustomization(
  header:
    | (Partial<LiveMeterProfileData["headerCustomization"]> & LegacyHeaderKeys)
    | null
    | undefined,
): LiveMeterProfileData["headerCustomization"] {
  const defaults = createDefaultLiveMeterProfileData().headerCustomization;
  const merged: Record<string, unknown> = {
    ...defaults,
    ...header,
    controlButtonSize:
      header?.controlButtonSize ??
      header?.resetButtonSize ??
      header?.pauseButtonSize ??
      defaults.controlButtonSize,
    controlButtonPadding:
      header?.controlButtonPadding ??
      header?.resetButtonPadding ??
      header?.pauseButtonPadding ??
      defaults.controlButtonPadding,
  };
  if (header?.headerLayoutMode === "classic") {
    merged["headerCustomLayout"] = cloneHeaderCustomLayout();
  }
  for (const key of LEGACY_HEADER_KEYS) delete merged[key];
  return merged as LiveMeterProfileData["headerCustomization"];
}

export function createDefaultLiveMeterState(): LiveMeterState {
  const profile: LiveMeterProfile = {
    ...createReferenceLiveMeterProfileData(),
    id: generateProfileId("live"),
    name: "",
  };
  return {
    mirroredProfileId: profile.id,
    profiles: [profile],
  };
}

function createMonitoringContent(): MonitoringContent {
  const monster = createDefaultMonsterMonitorState();
  return {
    schemaVersion: 0,
    skillMonitor: {
      buffAliases: {},
      buffIconOverrides: {},
      buffComposites: [],
      rowStyles: [],
      profiles: [skillContent(createDefaultSkillMonitorProfile())],
    },
    monsterMonitor: {
      ...monsterContent(monster),
      profiles: monster.profiles.map((p) => monsterContent(p)),
    },
    loadouts: createDefaultLoadoutsState(),
    liveMeter: createDefaultLiveMeterState(),
    skillDamage: createDamageStateContent(),
  };
}

/** Input to the legacy settings migration. The live store uses MonitoringContent. */
export type MonitoringSettingsState = {
  schemaVersion: number;
  skillMonitor: SkillMonitorState;
  monsterMonitor: MonsterMonitorState;
  loadouts: LoadoutsState;
  liveMeter: LiveMeterState;
  skillDamage: SkillDamageState;
};

export function createDefaultMonitoringSettingsState(): MonitoringSettingsState {
  return {
    schemaVersion: 0,
    skillMonitor: {
      buffAliases: {},
      buffIconOverrides: {},
      buffComposites: [],
      rowStyles: [],
      profiles: [createDefaultSkillMonitorProfile()],
    },
    monsterMonitor: createDefaultMonsterMonitorState(),
    loadouts: createDefaultLoadoutsState(),
    liveMeter: createDefaultLiveMeterState(),
    skillDamage: createDefaultSkillDamageState(),
  };
}

export function createDefaultMinimapConfig(): MinimapConfig {
  return {
    enabled: true,
    autoHideInDailyScenes: false,
    hideNormalTeammates: true,
    hideAllTeammates: false,
    showBoss: false,
    showMarkers: false,
    showTeamMarks: false,
    showMapPanel: false,
    showInfoPanel: false,
    mapPanel: { x: 24, y: 24, width: 340, scale: 1 },
    infoPanel: { x: 384, y: 24, width: 300, scale: 1 },
    entityColors: {
      local: "#f8fafc",
      teammate: "#38bdf8",
      boss: "#ef4444",
    },
    entitySizes: {
      local: 4,
      teammate: 4,
      boss: 10,
      other: 10,
    },
    markerColors: { ...DEFAULT_MINIMAP_MARKER_COLORS },
    localRing: {
      enabled: true,
      color: "#ffffff",
      width: 2,
    },
    localFacing: {
      enabled: false,
    },
    mapPanelStyle: {
      backgroundOpacity: DEFAULT_MINIMAP_MAP_BACKGROUND_OPACITY,
    },
    infoPanelStyle: {
      backgroundOpacity: DEFAULT_MINIMAP_INFO_BACKGROUND_OPACITY,
    },
    deadStyle: {
      shape: "default",
      color: "#ef4444",
      opacity: 0.35,
    },
    mechanicVoiceConfigs: {},
  };
}

const DEFAULT_GENERAL_SETTINGS = {
  showYourName: "Show Your Name",
  showOthersName: "Show Others' Name",
  showYourAbilityScore: true,
  showOthersAbilityScore: true,
  showYourSeasonStrength: false,
  showOthersSeasonStrength: false,
  showFantasyCastIcons: false,
  relativeToTopDPSPlayer: true,
  relativeToTopDPSSkill: true,
  relativeToTopHealPlayer: true,
  relativeToTopHealSkill: true,
  relativeToTopTankedPlayer: true,
  relativeToTopTankedSkill: true,
  shortenAbilityScore: true,
  shortenDps: true,
  shortenTps: true,
  abbreviationStyle: "western" as "western" | "cn",
  abbreviatedDecimalPlaces: 1,
  eventUpdateRateMs: 200,
  trainingWindowMs: 183_000,
  trainingLockPolicy: "eliteDummies" as "eliteDummies" | "firstMonster",
  /** Monster ids whose incoming player damage is left out of the DPS stats.
   * Shared by the spread defaults, so it is only ever replaced, never
   * mutated in place. */
  excludedDamageMonsterIds: [] as number[],
};

export function createDefaultHistorySettings() {
  return {
    general: {
      ...DEFAULT_GENERAL_SETTINGS,
      timelineLaneH: 44,
      timelineCurveH: 300,
      instantDpsWindowSec: 10,
    },
    dpsPlayers: { ...DEFAULT_HISTORY_STATS },
    dpsSkillBreakdown: { ...DEFAULT_HISTORY_STATS },
    healPlayers: { ...DEFAULT_HISTORY_HEAL_STATS },
    healSkillBreakdown: { ...DEFAULT_HISTORY_STATS },
    tankedPlayers: { ...DEFAULT_HISTORY_TANKED_STATS },
    tankedSkillBreakdown: { ...DEFAULT_HISTORY_TANKED_SKILL_STATS },
  };
}

export type HistorySettings = ReturnType<typeof createDefaultHistorySettings>;

function mergeSettingsSection<T extends object>(
  defaults: T,
  value: unknown,
): T {
  return {
    ...defaults,
    ...(typeof value === "object" && value !== null && !Array.isArray(value)
      ? value
      : {}),
  };
}

export function normalizeHistorySettings(value: unknown): HistorySettings {
  const defaults = createDefaultHistorySettings();
  const source =
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};

  return {
    general: mergeSettingsSection(defaults.general, source["general"]),
    dpsPlayers: mergeSettingsSection(defaults.dpsPlayers, source["dpsPlayers"]),
    dpsSkillBreakdown: mergeSettingsSection(
      defaults.dpsSkillBreakdown,
      source["dpsSkillBreakdown"],
    ),
    healPlayers: mergeSettingsSection(
      defaults.healPlayers,
      source["healPlayers"],
    ),
    healSkillBreakdown: mergeSettingsSection(
      defaults.healSkillBreakdown,
      source["healSkillBreakdown"],
    ),
    tankedPlayers: mergeSettingsSection(
      defaults.tankedPlayers,
      source["tankedPlayers"],
    ),
    tankedSkillBreakdown: mergeSettingsSection(
      defaults.tankedSkillBreakdown,
      source["tankedSkillBreakdown"],
    ),
  };
}

export const DEFAULT_CLASS_COLORS: Record<string, string> = {
  Stormblade: "#674598",
  "Frost Mage": "#4de3d1",
  "Flame Berserker": "#e64a19",
  "Wind Knight": "#0099c6",
  "Verdant Oracle": "#66aa00",
  "Heavy Guardian": "#b38915",
  Marksman: "#ffee00",
  "Shield Knight": "#7b9aa2",
  "Beat Performer": "#ee2e48",
};

export const CLASS_SPEC_MAP: Record<string, string> = {
  Iaido: "Stormblade",
  Moonstrike: "Stormblade",
  Icicle: "Frost Mage",
  Frostbeam: "Frost Mage",
  Voidflame: "Flame Berserker",
  Blazecrimson: "Flame Berserker",
  Vanguard: "Wind Knight",
  Skyward: "Wind Knight",
  Smite: "Verdant Oracle",
  Lifebind: "Verdant Oracle",
  Earthfort: "Heavy Guardian",
  Block: "Heavy Guardian",
  Wildpack: "Marksman",
  Falconry: "Marksman",
  Recovery: "Shield Knight",
  Shield: "Shield Knight",
  Dissonance: "Beat Performer",
  Concerto: "Beat Performer",
};

export const CLASS_SPEC_NAMES = Object.keys(CLASS_SPEC_MAP);

export const DEFAULT_CLASS_SPEC_COLORS: Record<string, string> = {
  // Stormblade
  Iaido: "#9b6cf0",
  Moonstrike: "#4a2f80",
  // Frost Mage
  Icicle: "#8ff7ee",
  Frostbeam: "#2fbfb3",
  // Flame Berserker
  Voidflame: "#ff6d3a",
  Blazecrimson: "#c41e00",
  // Wind Knight
  Vanguard: "#4ddff6",
  Skyward: "#006b8f",
  // Verdant Oracle
  Smite: "#b9f36e",
  Lifebind: "#3b6d00",
  // Heavy Guardian
  Earthfort: "#e6c25a",
  Block: "#7b5b08",
  // Marksman
  Wildpack: "#fff9a6",
  Falconry: "#cab400",
  // Shield Knight
  Recovery: "#b6d1d6",
  Shield: "#4f6b70",
  // Beat Performer
  Dissonance: "#ff7b94",
  Concerto: "#9f1322",
};

export const DEFAULT_FONT_SIZES = {
  xs: 10, // Extra small - labels, hints (default 0.625rem = 10px)
  sm: 12, // Small - secondary text (default 0.75rem = 12px)
  base: 14, // Base - default text (default 0.875rem = 14px)
  lg: 16, // Large - emphasis (default 1rem = 16px)
  xl: 20, // Extra large - titles (default 1.25rem = 20px)
};

// Live table customization defaults
export const DEFAULT_LIVE_TABLE_SETTINGS = {
  // Compact mode - shows single-line rows with only total(rate) + pct, no header
  compactMode: false,
  // Only takes effect when compactMode is on; extends compact rows to skill/monster detail pages
  compactIncludeDetails: false,
  // Which secondary value to show inside the parentheses for DPS compact view
  compactDpsKey: "dps" as "dps" | "tdps",

  // Player row settings
  playerRowHeight: 28,
  playerFontSize: 13,
  playerIconSize: 20,

  // Table header settings
  showTableHeader: true,
  tableHeaderHeight: 24,
  tableHeaderFontSize: 11,
  tableHeaderTextColor: "#a1a1aa",

  // Abbreviated numbers (K, M, %)
  abbreviatedFontSize: 10,

  // Skill row settings (separate from player rows)
  skillRowHeight: 24,
  skillFontSize: 12,
  skillIconSize: 18,

  skillShowHeader: true,
  skillHeaderHeight: 22,
  skillHeaderFontSize: 10,
  skillHeaderTextColor: "#a1a1aa",
  skillAbbreviatedFontSize: 9,

  // Skill-specific row glow / highlight customization (separate from player rows)
  skillRowGlowMode: "gradient-underline" as
    | "gradient-underline"
    | "gradient"
    | "solid",
  skillRowGlowOpacity: 0.15,
  skillRowBorderRadius: 0,
  // Row glow / highlight customization
  // modes: 'gradient-underline' (gradient + neon underline), 'gradient' (gradient only), 'solid' (solid color fill)
  rowGlowMode: "gradient-underline" as
    | "gradient-underline"
    | "gradient"
    | "solid",
  // opacity applied to the fill (0-1)
  rowGlowOpacity: 0.15,
  // border height in pixels for the neon underline effect
  rowGlowBorderHeight: 2,
  // box-shadow spread/blur for the neon border
  rowGlowSpread: 8,
  // Note: glow always uses the detected class/spec color.
  // Row border customization
  rowBorderRadius: 0,
};

// (Header preset constants removed - header defaults inlined into DEFAULT_SETTINGS)

export const FONT_SIZE_LABELS: Record<string, string> = {
  xs: "超小",
  sm: "小",
  base: "标准",
  lg: "大",
  xl: "超大",
};

// Default custom theme colors (based on dark theme)
export type CustomThemeColors = {
  backgroundMain: string;
  backgroundLive: string;
  foreground: string;
  surface: string;
  surfaceForeground: string;
  primary: string;
  primaryForeground: string;
  secondary: string;
  secondaryForeground: string;
  muted: string;
  mutedForeground: string;
  accent: string;
  accentForeground: string;
  destructive: string;
  destructiveForeground: string;
  border: string;
  input: string;
  tooltipBg: string;
  tooltipBorder: string;
  tooltipFg: string;
  tableTextColor: string;
  tableAbbreviatedColor: string;
};

export const DEFAULT_CUSTOM_THEME_COLORS: CustomThemeColors = {
  backgroundMain: "rgba(33, 33, 33, 1)",
  backgroundLive: "rgba(33, 33, 33, 1)",
  foreground: "rgba(226, 226, 226, 1)",
  surface: "rgba(41, 41, 41, 1)",
  surfaceForeground: "rgba(226, 226, 226, 1)",
  primary: "rgba(166, 166, 166, 1)",
  primaryForeground: "rgba(33, 33, 33, 1)",
  secondary: "rgba(64, 64, 64, 1)",
  secondaryForeground: "rgba(226, 226, 226, 1)",
  muted: "rgba(56, 56, 56, 1)",
  mutedForeground: "rgba(138, 138, 138, 1)",
  accent: "rgba(82, 82, 82, 1)",
  accentForeground: "rgba(226, 226, 226, 1)",
  destructive: "rgba(220, 80, 80, 1)",
  destructiveForeground: "rgba(255, 255, 255, 1)",
  border: "rgba(74, 74, 74, 1)",
  input: "rgba(64, 64, 64, 1)",
  tooltipBg: "rgba(33, 33, 33, 0.92)",
  tooltipBorder: "rgba(74, 74, 74, 0.55)",
  tooltipFg: "rgba(226, 226, 226, 1)",
  tableTextColor: "#ffffff",
  tableAbbreviatedColor: "#71717a",
};

export const DEFAULT_MAIN_THEME_COLORS: CustomThemeColors = {
  ...DEFAULT_CUSTOM_THEME_COLORS,
  ...COLOR_PRESETS["green"]!.vars,
};

// Labels for custom theme color variables
export const CUSTOM_THEME_COLOR_LABELS: Record<
  string,
  { label: string; description: string; category: string }
> = {
  backgroundMain: {
    label: "背景（主窗口）",
    description: "主窗口背景颜色",
    category: "Base",
  },
  backgroundLive: {
    label: "背景（实时）",
    description: "实时统计窗口背景颜色",
    category: "Base",
  },
  foreground: { label: "前景", description: "主要文本颜色", category: "Base" },
  surface: {
    label: "表面",
    description: "卡片、弹窗和面板的背景颜色",
    category: "Surfaces",
  },
  surfaceForeground: {
    label: "表面文本",
    description: "表面上的文本颜色",
    category: "Surfaces",
  },
  primary: { label: "主色", description: "主要强调色", category: "Accents" },
  primaryForeground: {
    label: "主色文本",
    description: "主色元素上的文本颜色",
    category: "Accents",
  },
  secondary: { label: "次色", description: "次要强调色", category: "Accents" },
  secondaryForeground: {
    label: "次色文本",
    description: "次色元素上的文本颜色",
    category: "Accents",
  },
  muted: {
    label: "柔和",
    description: "柔和/低调的背景颜色",
    category: "Utility",
  },
  mutedForeground: {
    label: "柔和文本",
    description: "低调的文本颜色",
    category: "Utility",
  },
  accent: { label: "强调", description: "高亮强调色", category: "Accents" },
  accentForeground: {
    label: "强调文本",
    description: "强调色元素上的文本颜色",
    category: "Accents",
  },
  destructive: {
    label: "破坏性",
    description: "错误/危险颜色",
    category: "Utility",
  },
  destructiveForeground: {
    label: "破坏性文本",
    description: "破坏性元素上的文本颜色",
    category: "Utility",
  },
  border: { label: "边框", description: "边框颜色", category: "Utility" },
  input: {
    label: "输入框",
    description: "输入框背景颜色",
    category: "Utility",
  },
  tableTextColor: {
    label: "表格文本",
    description: "实时表格中的文本颜色",
    category: "Tables",
  },
  tableAbbreviatedColor: {
    label: "后缀颜色",
    description: "表格中 K、M、% 后缀的颜色",
    category: "Tables",
  },
  tooltipBg: {
    label: "提示背景",
    description: "提示框背景颜色",
    category: "Tooltip",
  },
  tooltipBorder: {
    label: "提示边框",
    description: "提示框边框颜色",
    category: "Tooltip",
  },
  tooltipFg: {
    label: "提示文本",
    description: "提示框文本颜色",
    category: "Tooltip",
  },
};

/**
 * Live-meter-scoped appearance: the theme palette and class/spec colors that
 * apply to the live overlay (and, for class colors, the main window's
 * history views too) and are shared whenever a loadout is exported. Main
 * window chrome and global assets (background image, custom fonts) stay on
 * `accessibility` — see `DEFAULT_SETTINGS.accessibility` below.
 */
export type LiveAppearance = {
  themeColors: CustomThemeColors;
  classColors: Record<string, string>;
  useClassSpecColors: boolean;
  classSpecColors: Record<string, string>;
};

export function createDefaultLiveAppearance(): LiveAppearance {
  return {
    themeColors: { ...DEFAULT_CUSTOM_THEME_COLORS },
    classColors: { ...DEFAULT_CLASS_COLORS },
    useClassSpecColors: false,
    classSpecColors: { ...DEFAULT_CLASS_SPEC_COLORS },
  };
}

const DEFAULT_SETTINGS = {
  i18n: {
    locale: "zh-CN" as AppLocale,
  },
  accessibility: {
    blur: false,
    clickthrough: false,
    exitOnClose: false,
    fontSizes: { ...DEFAULT_FONT_SIZES },
    customThemeColors: { ...DEFAULT_MAIN_THEME_COLORS },
    // Background image settings
    backgroundImage: "" as string,
    backgroundImageEnabled: false,
    backgroundImageMode: "cover" as "cover" | "contain",
    backgroundImageContainColor: "rgba(0, 0, 0, 0)",
    backgroundImageOpacity: 100,
    // Custom font settings
    customFontSansEnabled: false,
    customFontSansUrl: "" as string,
    customFontSansName: "" as string,
    customFontMonoEnabled: false,
    customFontMonoUrl: "" as string,
    customFontMonoName: "" as string,
    customFontApplyToOverlay: false,
  },
  shortcuts: {
    showLiveMeter: "",
    hideLiveMeter: "",
    toggleLiveMeter: "",
    toggleOverlayWindow: "",
    enableClickthrough: "",
    disableClickthrough: "",
    toggleClickthrough: "",
    resetEncounter: "",
    togglePauseEncounter: "",
    hardReset: "",
    toggleBossHp: "",
    toggleOverlayEdit: "",
    inspectTeammateMode: "alt" as TeammateInspectionMode,
    inspectTeammate: "",
    toggleMinimizeAll: "",
  },
  moduleSync: {
    enabled: false,
    apiKey: "",
    baseUrl: "https://your-api-server.com/api/v1",
    autoSyncIntervalMinutes: 0,
    autoUpload: true,
    marketUpload: true,
  },
  monitoring: createMonitoringContent(),
  minimap: minimapContent(createDefaultMinimapConfig()),
  voice: createDefaultVoiceSettings(),
  challengeWatch: createDefaultChallengeWatchState(),
  /** The user's own challenge presets — global, not tied to a loadout. */
  challengePresets:
    createDefaultChallengePresetLibrary() as ChallengePresetLibrary,
  live: {
    general: { ...DEFAULT_GENERAL_SETTINGS },
    columnLabels: createDefaultDpsColumnLabels(),
    dpsPlayers: { ...DEFAULT_STATS },
    dpsSkillBreakdown: { ...DEFAULT_STATS },
    healPlayers: { ...DEFAULT_STATS },
    healSkillBreakdown: { ...DEFAULT_STATS },
    tankedPlayers: { ...DEFAULT_LIVE_TANKED_PLAYER_STATS },
    tankedSkillBreakdown: { ...DEFAULT_LIVE_TANKED_SKILL_STATS },
    deathReplay: { ...DEFAULT_DEATH_REPLAY_COLUMNS },
    tableCustomization: { ...DEFAULT_LIVE_TABLE_SETTINGS },
    headerCustomization: {
      windowPadding: 12,
      headerPadding: 8,
      headerCustomLayout: cloneHeaderCustomLayout() as HeaderCustomLayout,
      showTimer: true,
      showActiveTimer: false,
      showSceneName: true,
      showResetButton: true,
      showPauseButton: true,
      showHistoryButton: false,
      showBossOnlyButton: true,
      showSettingsButton: true,
      showMinimizeButton: true,
      showHeaderControl: true,
      showTotalDamage: true,
      showTotalDps: true,
      showBossHealth: true,
      showNavigationTabs: true,
      showDeathTab: false,
      timerLabelFontSize: 12,
      timerFontSize: 18,
      activeTimerFontSize: 18,
      sceneNameFontSize: 14,
      controlButtonSize: 20,
      controlButtonPadding: 8,
      headerScale: 100,
      totalDamageLabelFontSize: 14,
      totalDamageValueFontSize: 18,
      totalDpsLabelFontSize: 14,
      totalDpsValueFontSize: 18,
      bossHealthLayout: "vertical" as "vertical" | "horizontal",
      bossHealthLabelFontSize: 14,
      bossHealthNameFontSize: 14,
      bossHealthValueFontSize: 14,
      bossHealthPercentFontSize: 14,
      navTabFontSize: 11,
      navTabPaddingX: 14,
      navTabPaddingY: 6,
    },
  },
  history: createDefaultHistorySettings(),
};

// We need flattened settings for every update to be able to auto-detect new changes
function minimapContent<T extends object>(
  config: T,
): Omit<T, "mapPanel" | "infoPanel"> {
  const content = { ...config };
  Reflect.deleteProperty(content, "mapPanel");
  Reflect.deleteProperty(content, "infoPanel");
  return content;
}

// The plugin otherwise logs a failed load and resolves start() with defaults.
function storeReadError(error: unknown) {
  if (typeof window !== "undefined") throw error;
}

const RUNE_STORE_OPTIONS = { autoStart: true, saveOnChange: true };
const LIVE_RUNE_STORE_OPTIONS = {
  autoStart: false,
  saveOnChange: false,
  saveOnExit: false,
  hooks: { error: storeReadError },
} as const;
// Settings pages write this store while sliders move and names are typed.
// Every write still reaches the other windows at once (the HUD previews
// it); only the disk write waits for a pause. Exit and the updater's
// restart flush a pending write (tauri-store `on_exit`).
const monitoringStore = new RuneStore(
  "monitoring",
  DEFAULT_SETTINGS.monitoring,
  {
    ...RUNE_STORE_OPTIONS,
    autoStart: false,
    saveStrategy: "debounce",
    saveInterval: 500,
    hooks: {
      error: storeReadError,
      beforeBackendSync: (state) => (isApplyingSavedMigration() ? null : state),
    },
  },
);
const accessibilityStore = new RuneStore(
  "accessibility",
  DEFAULT_SETTINGS.accessibility,
  { ...RUNE_STORE_OPTIONS, autoStart: false, hooks: { error: storeReadError } },
);
let accessibilityStartPromise: Promise<void> | null = null;

export function startAccessibilityStore(): Promise<void> {
  accessibilityStartPromise ??= accessibilityStore.start();
  return accessibilityStartPromise;
}

/**
 * Uploaded skill damage fonts, kept out of `monitoring` so editing damage
 * settings never rewrites font data. Started with the bootstrap stores, as
 * the v8 migration writes fonts into it.
 */
const skillDamageFontsStore = new RuneStore(
  "skillDamageFonts",
  { fonts: [] } as SkillDamageFontsState,
  { ...RUNE_STORE_OPTIONS, autoStart: false, hooks: { error: storeReadError } },
);
let skillDamageFontsStartPromise: Promise<void> | null = null;

export function startSkillDamageFontsStore(): Promise<void> {
  skillDamageFontsStartPromise ??= skillDamageFontsStore.start();
  return skillDamageFontsStartPromise;
}

/**
 * What history records (app settings → 历史记录; normalized by
 * `ensureHistoryRecording`). Global on purpose: kept out of
 * `history.general` and the skill monitor profiles, which travel with
 * loadouts. Started with the bootstrap stores so the first runtime snapshot
 * already carries the saved choices.
 */
const historyRecordingStore = new RuneStore(
  "historyRecording",
  {
    casts: structuredClone(trackedCastPresets),
    buffIds: [],
  } as HistoryRecordingState,
  { ...RUNE_STORE_OPTIONS, autoStart: false },
);
let historyRecordingStartPromise: Promise<void> | null = null;

export function startHistoryRecordingStore(): Promise<void> {
  historyRecordingStartPromise ??= historyRecordingStore.start();
  return historyRecordingStartPromise;
}

function monitoringSection<
  K extends keyof Omit<MonitoringContent, "schemaVersion">,
>(key: K): { readonly state: MonitoringContent[K] } {
  return {
    get state() {
      return monitoringStore.state[key];
    },
  };
}

export const SETTINGS = {
  i18n: new RuneStore("i18n", DEFAULT_SETTINGS.i18n, RUNE_STORE_OPTIONS),
  accessibility: accessibilityStore,
  shortcuts: new RuneStore("shortcuts", DEFAULT_SETTINGS.shortcuts, {
    ...RUNE_STORE_OPTIONS,
    hooks: {
      beforeFrontendSync: (state) => ({
        ...state,
        inspectTeammateMode: normalizeInspectionMode(state),
      }),
    },
  }),
  moduleSync: new RuneStore(
    "moduleSync",
    DEFAULT_SETTINGS.moduleSync,
    RUNE_STORE_OPTIONS,
  ),
  monitoring: monitoringStore,
  /** @deprecated Read/write through SETTINGS.monitoring.state.skillMonitor. */
  skillMonitor: monitoringSection("skillMonitor"),
  /** @deprecated Read/write through SETTINGS.monitoring.state.monsterMonitor. */
  monsterMonitor: monitoringSection("monsterMonitor"),
  /** @deprecated Read/write through SETTINGS.monitoring.state.loadouts. */
  loadouts: monitoringSection("loadouts"),
  /** @deprecated Read/write through SETTINGS.monitoring.state.liveMeter. */
  liveMeter: monitoringSection("liveMeter"),
  skillDamageFonts: skillDamageFontsStore,
  historyRecording: historyRecordingStore,
  minimap: new RuneStore("minimap", DEFAULT_SETTINGS.minimap, {
    ...RUNE_STORE_OPTIONS,
    autoStart: false,
    hooks: {
      error: storeReadError,
      beforeFrontendSync: (state) => ({
        ...minimapContent(state),
        ...normalizeMinimapMarkerSettings(state),
      }),
    },
  }),
  voice: new RuneStore("voice", DEFAULT_SETTINGS.voice, {
    ...RUNE_STORE_OPTIONS,
    hooks: { beforeFrontendSync: normalizeVoiceSettings },
  }),
  /**
   * Mirror store for the active loadout's forbidden-damage list (see
   * `LIVE_METER_STORES`). Kept at the top level (not nested under `live`)
   * so existing consumers (`SETTINGS.challengeWatch.state...`) keep working
   * unchanged.
   */
  challengeWatch: new RuneStore(
    "challengeWatch",
    DEFAULT_SETTINGS.challengeWatch,
    LIVE_RUNE_STORE_OPTIONS,
  ),
  /**
   * The user's challenge preset library. Its own small file (not inside
   * monitoring.json): presets are shared by every loadout.
   */
  challengePresets: new RuneStore(
    "challengePresets",
    DEFAULT_SETTINGS.challengePresets,
    RUNE_STORE_OPTIONS,
  ),
  live: {
    general: new RuneStore(
      "liveGeneral",
      DEFAULT_SETTINGS.live.general,
      LIVE_RUNE_STORE_OPTIONS,
    ),
    appearance: new RuneStore(
      "liveAppearance",
      createDefaultLiveAppearance(),
      LIVE_RUNE_STORE_OPTIONS,
    ),
    dps: {
      players: new RuneStore(
        "liveDpsPlayers",
        DEFAULT_SETTINGS.live.dpsPlayers,
        LIVE_RUNE_STORE_OPTIONS,
      ),
      skillBreakdown: new RuneStore(
        "liveDpsSkillBreakdown",
        DEFAULT_SETTINGS.live.dpsSkillBreakdown,
        LIVE_RUNE_STORE_OPTIONS,
      ),
    },
    heal: {
      players: new RuneStore(
        "liveHealPlayers",
        DEFAULT_SETTINGS.live.healPlayers,
        LIVE_RUNE_STORE_OPTIONS,
      ),
      skillBreakdown: new RuneStore(
        "liveHealSkillBreakdown",
        DEFAULT_SETTINGS.live.healSkillBreakdown,
        LIVE_RUNE_STORE_OPTIONS,
      ),
    },
    tanked: {
      players: new RuneStore(
        "liveTankedPlayers",
        DEFAULT_SETTINGS.live.tankedPlayers,
        LIVE_RUNE_STORE_OPTIONS,
      ),
      skills: new RuneStore(
        "liveTankedSkills",
        DEFAULT_SETTINGS.live.tankedSkillBreakdown,
        LIVE_RUNE_STORE_OPTIONS,
      ),
    },
    deathReplay: new RuneStore(
      "liveDeathReplay",
      DEFAULT_SETTINGS.live.deathReplay,
      LIVE_RUNE_STORE_OPTIONS,
    ),
    tableCustomization: new RuneStore(
      "liveTableCustomization",
      DEFAULT_SETTINGS.live.tableCustomization,
      LIVE_RUNE_STORE_OPTIONS,
    ),
    headerCustomization: new RuneStore(
      "liveHeaderCustomization",
      DEFAULT_SETTINGS.live.headerCustomization,
      LIVE_RUNE_STORE_OPTIONS,
    ),
    columnLabels: new RuneStore(
      "liveDpsColumnLabels",
      DEFAULT_SETTINGS.live.columnLabels,
      LIVE_RUNE_STORE_OPTIONS,
    ),
    // Column order settings
    columnOrder: {
      dpsPlayers: new RuneStore(
        "liveDpsPlayersColumnOrder",
        { order: DEFAULT_DPS_PLAYER_COLUMN_ORDER },
        LIVE_RUNE_STORE_OPTIONS,
      ),
      dpsSkills: new RuneStore(
        "liveDpsSkillsColumnOrder",
        { order: DEFAULT_DPS_SKILL_COLUMN_ORDER },
        LIVE_RUNE_STORE_OPTIONS,
      ),
      healPlayers: new RuneStore(
        "liveHealPlayersColumnOrder",
        { order: DEFAULT_HEAL_PLAYER_COLUMN_ORDER },
        LIVE_RUNE_STORE_OPTIONS,
      ),
      healSkills: new RuneStore(
        "liveHealSkillsColumnOrder",
        { order: DEFAULT_HEAL_SKILL_COLUMN_ORDER },
        LIVE_RUNE_STORE_OPTIONS,
      ),
      tankedPlayers: new RuneStore(
        "liveTankedPlayersColumnOrder",
        { order: DEFAULT_TANKED_PLAYER_COLUMN_ORDER },
        LIVE_RUNE_STORE_OPTIONS,
      ),
      tankedSkills: new RuneStore(
        "liveTankedSkillsColumnOrder",
        { order: DEFAULT_TANKED_SKILL_COLUMN_ORDER },
        LIVE_RUNE_STORE_OPTIONS,
      ),
      deathReplay: new RuneStore(
        "liveDeathReplayColumnOrder",
        { order: DEFAULT_DEATH_REPLAY_COLUMN_ORDER },
        LIVE_RUNE_STORE_OPTIONS,
      ),
    },
    // Sort settings
    sorting: {
      dpsPlayers: new RuneStore(
        "liveDpsPlayersSorting",
        DEFAULT_LIVE_SORT_SETTINGS.dpsPlayers,
        LIVE_RUNE_STORE_OPTIONS,
      ),
      dpsSkills: new RuneStore(
        "liveDpsSkillsSorting",
        DEFAULT_LIVE_SORT_SETTINGS.dpsSkills,
        LIVE_RUNE_STORE_OPTIONS,
      ),
      healPlayers: new RuneStore(
        "liveHealPlayersSorting",
        DEFAULT_LIVE_SORT_SETTINGS.healPlayers,
        LIVE_RUNE_STORE_OPTIONS,
      ),
      healSkills: new RuneStore(
        "liveHealSkillsSorting",
        DEFAULT_LIVE_SORT_SETTINGS.healSkills,
        LIVE_RUNE_STORE_OPTIONS,
      ),
      tankedPlayers: new RuneStore(
        "liveTankedPlayersSorting",
        DEFAULT_LIVE_SORT_SETTINGS.tankedPlayers,
        LIVE_RUNE_STORE_OPTIONS,
      ),
      tankedSkills: new RuneStore(
        "liveTankedSkillsSorting",
        DEFAULT_LIVE_SORT_SETTINGS.tankedSkills,
        LIVE_RUNE_STORE_OPTIONS,
      ),
    },
  },
  history: {
    general: new RuneStore(
      "historyGeneral",
      DEFAULT_SETTINGS.history.general,
      LIVE_RUNE_STORE_OPTIONS,
    ),
    dps: {
      players: new RuneStore(
        "historyDpsPlayers",
        DEFAULT_SETTINGS.history.dpsPlayers,
        LIVE_RUNE_STORE_OPTIONS,
      ),
      skillBreakdown: new RuneStore(
        "historyDpsSkillBreakdown",
        DEFAULT_SETTINGS.history.dpsSkillBreakdown,
        LIVE_RUNE_STORE_OPTIONS,
      ),
    },
    heal: {
      players: new RuneStore(
        "historyHealPlayers",
        DEFAULT_SETTINGS.history.healPlayers,
        LIVE_RUNE_STORE_OPTIONS,
      ),
      skillBreakdown: new RuneStore(
        "historyHealSkillBreakdown",
        DEFAULT_SETTINGS.history.healSkillBreakdown,
        LIVE_RUNE_STORE_OPTIONS,
      ),
    },
    tanked: {
      players: new RuneStore(
        "historyTankedPlayers",
        DEFAULT_SETTINGS.history.tankedPlayers,
        LIVE_RUNE_STORE_OPTIONS,
      ),
      skillBreakdown: new RuneStore(
        "historyTankedSkillBreakdown",
        DEFAULT_SETTINGS.history.tankedSkillBreakdown,
        LIVE_RUNE_STORE_OPTIONS,
      ),
    },
  },
  // persisted app metadata (tracks which app version the user last saw)
  appVersion: new RuneStore("appVersion", { value: "" }, RUNE_STORE_OPTIONS),
  packetCapture: new RuneStore(
    "packetCapture",
    { method: "Npcap", npcapDevice: "" },
    RUNE_STORE_OPTIONS,
  ),
  // Remembered history-detail choices (timeline selectors, buff section).
  // Global on purpose: kept out of `history.general`, which travels with
  // loadouts (see history-view-prefs.ts).
  historyView: new RuneStore("historyView", createDefaultHistoryViewPrefs(), {
    ...RUNE_STORE_OPTIONS,
    autoStart: false,
  }),
  hudDisplayLayout: new RuneStore<DeviceLayouts>(
    "hudDisplayLayout",
    { byLoadout: {} },
    {
      ...RUNE_STORE_OPTIONS,
      autoStart: false,
      hooks: {
        error: storeReadError,
        beforeFrontendSync: (state) => ({
          byLoadout: state.byLoadout ?? {},
          pendingPlacements: state.pendingPlacements ?? {},
        }),
        beforeBackendSync: (state) =>
          isApplyingSavedMigration() ? null : state,
      },
    },
  ),
};

// A second start() can resolve while the initial load is still pending.
// Wait for the first read before mounting the history chart or burst review.
let historyViewStartPromise: Promise<void> | null = null;

export function startHistoryViewStore(): Promise<void> {
  historyViewStartPromise ??= SETTINGS.historyView.start().catch((error) => {
    // The encounter is still usable with the in-memory view preferences.
    console.warn("Failed to load history view preferences", error);
  });
  return historyViewStartPromise;
}

const LIVE_METER_STORES = [
  SETTINGS.live.general,
  SETTINGS.live.appearance,
  SETTINGS.challengeWatch,
  SETTINGS.live.dps.players,
  SETTINGS.live.dps.skillBreakdown,
  SETTINGS.live.heal.players,
  SETTINGS.live.heal.skillBreakdown,
  SETTINGS.live.tanked.players,
  SETTINGS.live.tanked.skills,
  SETTINGS.live.deathReplay,
  SETTINGS.live.tableCustomization,
  SETTINGS.live.headerCustomization,
  SETTINGS.live.columnLabels,
  SETTINGS.live.columnOrder.dpsPlayers,
  SETTINGS.live.columnOrder.dpsSkills,
  SETTINGS.live.columnOrder.healPlayers,
  SETTINGS.live.columnOrder.healSkills,
  SETTINGS.live.columnOrder.tankedPlayers,
  SETTINGS.live.columnOrder.tankedSkills,
  SETTINGS.live.columnOrder.deathReplay,
  SETTINGS.live.sorting.dpsPlayers,
  SETTINGS.live.sorting.dpsSkills,
  SETTINGS.live.sorting.healPlayers,
  SETTINGS.live.sorting.healSkills,
  SETTINGS.live.sorting.tankedPlayers,
  SETTINGS.live.sorting.tankedSkills,
  SETTINGS.history.general,
  SETTINGS.history.dps.players,
  SETTINGS.history.dps.skillBreakdown,
  SETTINGS.history.heal.players,
  SETTINGS.history.heal.skillBreakdown,
  SETTINGS.history.tanked.players,
  SETTINGS.history.tanked.skillBreakdown,
] as const;

export async function startLiveMeterStores(): Promise<void> {
  await Promise.all(LIVE_METER_STORES.map((store) => store.start()));
}

// Create flattened settings object for backwards compatibility
export const settings = {
  state: {
    i18n: SETTINGS.i18n.state,
    accessibility: SETTINGS.accessibility.state,
    shortcuts: SETTINGS.shortcuts.state,
    moduleSync: SETTINGS.moduleSync.state,
    get skillMonitor() {
      return SETTINGS.monitoring.state.skillMonitor;
    },
    get monsterMonitor() {
      return SETTINGS.monitoring.state.monsterMonitor;
    },
    get loadouts() {
      return SETTINGS.monitoring.state.loadouts;
    },
    minimap: SETTINGS.minimap.state,
    voice: SETTINGS.voice.state,
    challengeWatch: SETTINGS.challengeWatch.state,
    live: {
      general: SETTINGS.live.general.state,
      dps: {
        players: SETTINGS.live.dps.players.state,
        skillBreakdown: SETTINGS.live.dps.skillBreakdown.state,
      },
      heal: {
        players: SETTINGS.live.heal.players.state,
        skillBreakdown: SETTINGS.live.heal.skillBreakdown.state,
      },
      tanked: {
        players: SETTINGS.live.tanked.players.state,
        skills: SETTINGS.live.tanked.skills.state,
      },
      deathReplay: SETTINGS.live.deathReplay.state,
      tableCustomization: SETTINGS.live.tableCustomization.state,
      headerCustomization: SETTINGS.live.headerCustomization.state,
      columnLabels: SETTINGS.live.columnLabels.state,
      columnOrder: {
        dpsPlayers: SETTINGS.live.columnOrder.dpsPlayers.state,
        dpsSkills: SETTINGS.live.columnOrder.dpsSkills.state,
        healPlayers: SETTINGS.live.columnOrder.healPlayers.state,
        healSkills: SETTINGS.live.columnOrder.healSkills.state,
        tankedPlayers: SETTINGS.live.columnOrder.tankedPlayers.state,
        tankedSkills: SETTINGS.live.columnOrder.tankedSkills.state,
        deathReplay: SETTINGS.live.columnOrder.deathReplay.state,
      },
      sorting: {
        dpsPlayers: SETTINGS.live.sorting.dpsPlayers.state,
        dpsSkills: SETTINGS.live.sorting.dpsSkills.state,
        healPlayers: SETTINGS.live.sorting.healPlayers.state,
        healSkills: SETTINGS.live.sorting.healSkills.state,
        tankedPlayers: SETTINGS.live.sorting.tankedPlayers.state,
        tankedSkills: SETTINGS.live.sorting.tankedSkills.state,
      },
    },
    appVersion: SETTINGS.appVersion.state,
    history: {
      general: SETTINGS.history.general.state,
      dps: {
        players: SETTINGS.history.dps.players.state,
        skillBreakdown: SETTINGS.history.dps.skillBreakdown.state,
      },
      heal: {
        players: SETTINGS.history.heal.players.state,
        skillBreakdown: SETTINGS.history.heal.skillBreakdown.state,
      },
      tanked: {
        players: SETTINGS.history.tanked.players.state,
        skillBreakdown: SETTINGS.history.tanked.skillBreakdown.state,
      },
    },
  },
};

// Accessibility helpers

// Theme selection removed — app uses only the `custom` theme controlled by customThemeColors
