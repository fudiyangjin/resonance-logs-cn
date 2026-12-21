import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { emit, listen } from "@tauri-apps/api/event";
import { RuneStore, getStoreState } from "@tauri-store/svelte";
import { tick } from "svelte";
import { commands } from "./bindings";
import { jsonSettingsEqual } from "./settings-equality";
import type { MonitoringContent } from "./profile-content";
import {
  buffCompositeIds,
  ensureBuffComposites,
  pruneUnknownCompositeRefs,
} from "./buff-composites";
import { ensureBuffIconOverrides } from "./buff-icons";
import {
  separateLayouts,
  migrateDeviceLayouts,
  type LegacyMapPanels,
} from "./hud-layout/migrate";
import {
  finishLayoutMigration,
  saveMigrationSnapshot,
} from "./hud-layout/persistence";
import type { HudDisplayPreferences } from "./hud-layout/displays";
import type { StoredLayoutFrame } from "./hud-layout/transform";
import { ensureRowStyles, rowStyleValues } from "./hud-text-row";
import {
  adoptRowWidthsFromGaps,
  mapMonsterRowStyles,
  mapSkillRowStyles,
  pickMonsterRowStyles,
} from "./row-style-refs";
import {
  SETTINGS,
  adoptTeammateDutySkills,
  createDefaultLoadoutsState,
  createDefaultMonitoringSettingsState,
  createDefaultLiveAppearance,
  createDefaultLiveMeterProfileData,
  createDefaultLiveMeterState,
  createReferenceLiveMeterProfileData,
  mergeLiveHeaderCustomization,
  normalizeHistorySettings,
  normalizeDeathReplayColumnOrder,
  normalizeDpsSkillColumnOrder,
  normalizeHealSkillColumnOrder,
  normalizeTankedSkillColumnOrder,
  createDefaultMonsterMonitorState,
  createDefaultMonsterMonitorProfile,
  createDefaultCustomPanelStyle,
  createDefaultSkillMonitorProfile,
  createReferenceSkillMonitorProfile,
  deepCloneSettings,
  ensureBuffAliases,
  ensureDbmAliases,
  extractMonsterProfileData,
  generateProfileId,
  startAccessibilityStore,
  startLiveMeterStores,
  startSkillDamageFontsStore,
  startHistoryRecordingStore,
  withReferenceHudColors,
  withReferenceMonsterHudColors,
  type LiveAppearance,
  type LiveMeterProfile,
  type LiveMeterProfileData,
  type LiveMeterState,
  type Loadout,
  type BuffAliasMap,
  type LoadoutsState,
  type MonitoringSettingsState,
  type MonsterMonitorProfile,
  type MonsterMonitorState,
  type SkillMonitorProfile,
  type SkillMonitorState,
} from "./settings-store";
import { normalizeDpsColumnLabels } from "./column-labels";
import {
  adoptMonsterTextStyles,
  adoptSkillTextStyles,
} from "./hud-text-style-inheritance";
import { normalizeChallengeWatch } from "./challenge-watch";
import { ensureExcludedDamageMonsterIds } from "./damage-exclusion";
import { extractSkillDamageFromMonster } from "./skill-damage-migration";
import {
  mergeSkillDamageFonts,
  normalizeSkillDamageState,
  type SkillDamageFont,
  type SkillDamageProfile,
} from "./skill-damage-settings";
import { lookupDbmDefaultName } from "./config/dbm-table";
import { ensureEntityDurationEntries } from "./entity-duration-entries";
import { entriesFromLegacySkillDurationIds } from "./entity-duration-migration";
import { t } from "$lib/i18n/index.svelte";
import { normalizeMonsterProfileStyles } from "./monster-monitor-profile.svelte.js";
import {
  foldGroupBuffPriorities,
  normalizeSkillProfile,
} from "./skill-monitor-normalize";
import {
  isDefaultLiveMeterProfileData,
  isPristineLegacyMonitoring,
} from "./starter-loadout";
import { migrateMonsterBuffPanels } from "./monster-buff-panels";
import { migrateLegacyMonsterPanels } from "./monster-panel-migration";
import {
  adoptLegacyFantasyFields,
  type LegacyFantasyFields,
} from "./legacy-fantasy-monster-ids";
import {
  pruneMonsterAssociations,
  pruneSkillProfileAssociations,
} from "./profile-associations";
import type { MonsterVoiceSlice } from "./voice/subject-types";

export const CURRENT_MONITORING_SCHEMA_VERSION = 15;

const STATUS_REQUEST = "monitoring-settings-request";
const STATUS_EVENT = "monitoring-settings-status";
const RECOVERY_ATTEMPTED_SESSION_KEY = "monitoring-recovery-attempted";
const REMOTE_INITIALIZATION_TIMEOUT_MS = 15_000;
export const RECOVERY_NOTICE_STORAGE_KEY = "monitoring-recovery-notice";

export type MonitoringInitializationResult =
  | { status: "ready" }
  | { status: "reload-required"; recoveryPath: string };

type StartupStatus =
  | MonitoringInitializationResult
  | { status: "error"; message: string };

export function isMonitoringRecoveryAuthority(windowLabel: string): boolean {
  return windowLabel === "main";
}

export function canAttemptMonitoringRecovery(
  recoveryAttempted: string | null,
): boolean {
  return recoveryAttempted !== "1";
}

/** READY is a barrier, never a settings snapshot. Late or reloaded windows
 * can request the status again and load the latest committed data directly. */
async function announceStartup(status: StartupStatus) {
  const publish = () => emit(STATUS_EVENT, status);
  await listen(STATUS_REQUEST, () => void publish());
  await publish();
}

async function waitForRemoteInitialization(): Promise<MonitoringInitializationResult> {
  const response = Promise.withResolvers<StartupStatus>();
  let retry = false;
  const unsubscribe = await listen<StartupStatus>(STATUS_EVENT, (event) => {
    if (!retry) {
      response.resolve(event.payload);
    } else if (event.payload.status === "ready") {
      // The user retried only the main WebView. A failed overlay must
      // leave its error page as soon as the main window recovers.
      unsubscribe();
      window.location.reload();
    }
  });
  const timeout = globalThis.setTimeout(
    () =>
      response.resolve({
        status: "error",
        message: "timed out waiting for main-window monitoring settings",
      }),
    REMOTE_INITIALIZATION_TIMEOUT_MS,
  );
  try {
    await emit(STATUS_REQUEST);
    const result = await response.promise;
    if (result.status === "error") {
      retry = true;
      throw new Error(result.message);
    }
    return result;
  } finally {
    globalThis.clearTimeout(timeout);
    if (!retry) unsubscribe();
  }
}

type LegacySkillMonitorState = SkillMonitorState & {
  // Pre-v2 global flags that now live per-profile. Kept on the legacy shape
  // so old persisted stores can still be read during migration.
  enabled?: boolean;
  autoHideInDailyScenes?: boolean;
  activeProfileIndex?: number;
};

type LegacyLoadoutsState = LoadoutsState & {
  schemaVersion?: number;
};

/**
 * Pre-schema-3 `accessibility` also held the fields that moved into each
 * live profile's `appearance` (see `LiveAppearance`). Kept here only so the
 * v2 -> v3 migration can read whatever a user had already customized before
 * those fields are dropped from the `accessibility` store's type.
 */
type LegacyAccessibilityAppearance = {
  classColors?: Record<string, string>;
  useClassSpecColors?: boolean;
  classSpecColors?: Record<string, string>;
};

/** Reads the pre-migration global color settings to seed each live profile's new `appearance` field. */
function extractLegacyAppearanceFromAccessibility(): LiveAppearance {
  const legacy = SETTINGS.accessibility
    .state as unknown as typeof SETTINGS.accessibility.state &
    LegacyAccessibilityAppearance;
  const defaults = createDefaultLiveAppearance();
  return {
    themeColors: { ...defaults.themeColors, ...legacy.customThemeColors },
    classColors: { ...defaults.classColors, ...legacy.classColors },
    useClassSpecColors:
      legacy.useClassSpecColors ?? defaults.useClassSpecColors,
    classSpecColors: { ...defaults.classSpecColors, ...legacy.classSpecColors },
  };
}

export type LegacyMonitoringSources = {
  skillMonitor: LegacySkillMonitorState;
  monsterMonitor: MonsterMonitorState;
  loadouts: LegacyLoadoutsState;
};

function nextUniqueId(
  currentId: unknown,
  prefix: string,
  seen: Set<string>,
): string {
  const candidate = typeof currentId === "string" ? currentId.trim() : "";
  if (candidate && !seen.has(candidate)) {
    seen.add(candidate);
    return candidate;
  }
  let generated = generateProfileId(prefix);
  while (seen.has(generated)) generated = generateProfileId(prefix);
  seen.add(generated);
  return generated;
}

function normalizeSkillProfiles(
  profiles: SkillMonitorProfile[] | null | undefined,
): SkillMonitorProfile[] {
  const source = Array.isArray(profiles) ? profiles : [];
  const fallback =
    source.length > 0 ? source : [createReferenceSkillMonitorProfile()];
  const seen = new Set<string>();
  return fallback.map((profile) => {
    // Backfills fields added after this profile was first created (overlay
    // text-style toggles, panel-attr text style, etc.) so persisted storage
    // — and anything exported from it — converges on the current schema
    // instead of carrying stale gaps forever.
    const normalized = normalizeSkillProfile(profile);
    normalized.inlineBuffEntries = [];
    return {
      ...normalized,
      enabled: profile.enabled ?? false,
      autoHideInDailyScenes: profile.autoHideInDailyScenes ?? false,
      id: nextUniqueId(profile.id, "skill", seen),
    };
  });
}

function normalizeMonsterProfiles(
  state: MonsterMonitorState,
): MonsterMonitorProfile[] {
  const source = Array.isArray(state.profiles) ? state.profiles : [];
  const fallback =
    source.length > 0
      ? source
      : [
          {
            ...extractMonsterProfileData(state),
            id: generateProfileId("monster"),
            name: "",
          },
        ];
  const seen = new Set<string>();
  return fallback.map((profile) => {
    const normalized = normalizeMonsterProfileStyles(profile);
    return {
      ...normalized,
      enabled: profile.enabled ?? false,
      autoHideInDailyScenes: profile.autoHideInDailyScenes ?? false,
      id: nextUniqueId(profile.id, "monster", seen),
    };
  });
}

function defaultLoadoutName(
  profile: SkillMonitorProfile,
  index: number,
): string {
  return (
    profile.name.trim() ||
    (index === 0
      ? t("skillMonitor.defaults.defaultProfileName")
      : t("skillMonitor.defaults.profileName", { index: index + 1 }))
  );
}

function buildDefaultLoadouts(
  skillProfiles: SkillMonitorProfile[],
  monsterProfileId: string,
  liveProfileId: string,
  damageProfileId: string,
  activeProfileIndex = 0,
  starterPlaceholder = false,
): LoadoutsState {
  const items = skillProfiles.map<Loadout>((profile, index) => ({
    id: generateProfileId("loadout"),
    name: defaultLoadoutName(profile, index),
    skillProfileId: profile.id,
    monsterProfileId,
    liveProfileId,
    damageProfileId,
    starterPlaceholder: starterPlaceholder && skillProfiles.length === 1,
    linkedTalentStageCfgId: null,
  }));
  const activeIndex = Math.min(
    Math.max(Number.isFinite(activeProfileIndex) ? activeProfileIndex : 0, 0),
    items.length - 1,
  );
  return {
    ...createDefaultLoadoutsState(),
    activeId: items[activeIndex]?.id ?? items[0]?.id ?? "",
    items,
  };
}

function normalizeLoadouts(
  state: LoadoutsState,
  skillProfiles: SkillMonitorProfile[],
  monsterProfiles: MonsterMonitorProfile[],
  liveProfiles: LiveMeterProfile[],
  damageProfiles: SkillDamageProfile[],
): LoadoutsState {
  const skillIds = new Set(skillProfiles.map((profile) => profile.id));
  const monsterIds = new Set(monsterProfiles.map((profile) => profile.id));
  const liveIds = new Set(liveProfiles.map((profile) => profile.id));
  const damageIds = new Set(damageProfiles.map((profile) => profile.id));
  const fallbackSkillId = skillProfiles[0]!.id;
  const fallbackMonsterId = monsterProfiles[0]!.id;
  const fallbackLiveId = liveProfiles[0]!.id;
  const fallbackDamageId = damageProfiles[0]!.id;
  const seen = new Set<string>();
  const items = (Array.isArray(state.items) ? state.items : []).map(
    (item, index): Loadout => ({
      id: nextUniqueId(item.id, "loadout", seen),
      name: item.name.trim() || `Loadout ${index + 1}`,
      skillProfileId: skillIds.has(item.skillProfileId)
        ? item.skillProfileId
        : fallbackSkillId,
      monsterProfileId: monsterIds.has(item.monsterProfileId)
        ? item.monsterProfileId
        : fallbackMonsterId,
      liveProfileId: liveIds.has(item.liveProfileId)
        ? item.liveProfileId
        : fallbackLiveId,
      damageProfileId: damageIds.has(item.damageProfileId)
        ? item.damageProfileId
        : fallbackDamageId,
      starterPlaceholder: Boolean(item.starterPlaceholder),
      linkedTalentStageCfgId:
        typeof item.linkedTalentStageCfgId === "number" &&
        Number.isFinite(item.linkedTalentStageCfgId)
          ? item.linkedTalentStageCfgId
          : null,
    }),
  );
  if (items.length === 0) {
    return buildDefaultLoadouts(
      skillProfiles,
      fallbackMonsterId,
      fallbackLiveId,
      fallbackDamageId,
    );
  }
  return {
    layoutsById: state.layoutsById ?? {},
    ...(state.pendingLayouts ? { pendingLayouts: state.pendingLayouts } : {}),
    ...(state.layoutCoordinates
      ? { layoutCoordinates: state.layoutCoordinates }
      : {}),
    activeId: items.some((item) => item.id === state.activeId)
      ? state.activeId
      : items[0]!.id,
    items,
    firstRunPromptDismissed: Boolean(state.firstRunPromptDismissed),
    autoSwitchBySpec: state.autoSwitchBySpec ?? true,
  };
}

function normalizeLiveProfiles(
  state: LiveMeterState | null | undefined,
): LiveMeterState {
  if (!state || !Array.isArray(state.profiles) || state.profiles.length === 0) {
    return createDefaultLiveMeterState();
  }
  const seen = new Set<string>();
  const profiles = state.profiles.map((profile) => {
    const defaults = createDefaultLiveMeterProfileData();
    return {
      ...defaults,
      ...profile,
      general: {
        ...defaults.general,
        ...profile.general,
        showFantasyCastIcons: profile.general?.showFantasyCastIcons === true,
        excludedDamageMonsterIds: ensureExcludedDamageMonsterIds(
          profile.general?.excludedDamageMonsterIds,
        ),
      },
      history: normalizeHistorySettings(profile.history),
      columnLabels: normalizeDpsColumnLabels(profile.columnLabels),
      deathReplay: {
        ...defaults.deathReplay,
        ...profile.deathReplay,
      },
      columnOrder: {
        ...defaults.columnOrder,
        ...profile.columnOrder,
        dpsSkills: {
          order: normalizeDpsSkillColumnOrder(
            profile.columnOrder?.dpsSkills?.order,
          ),
        },
        healSkills: {
          order: normalizeHealSkillColumnOrder(
            profile.columnOrder?.healSkills?.order,
          ),
        },
        tankedSkills: {
          order: normalizeTankedSkillColumnOrder(
            profile.columnOrder?.tankedSkills?.order,
          ),
        },
        deathReplay: {
          order: normalizeDeathReplayColumnOrder(
            profile.columnOrder?.deathReplay?.order,
          ),
        },
      },
      headerCustomization: mergeLiveHeaderCustomization(
        profile.headerCustomization,
      ),
      // Converts the legacy flat `forbiddenDamageIds` list into groups.
      challengeWatch: normalizeChallengeWatch(profile.challengeWatch),
      id: nextUniqueId(profile.id, "live", seen),
    };
  });
  const mirroredId = profiles.some((p) => p.id === state.mirroredProfileId)
    ? state.mirroredProfileId
    : profiles[0]!.id;
  return { mirroredProfileId: mirroredId, profiles };
}

/**
 * Points the live-meter mirror at the active loadout's live profile. The
 * actual mirror stores (`SETTINGS.live.*`) are separate RuneStores and get
 * synced separately (see `applyActiveLiveProfileToMirror` in
 * `live-meter-profile.svelte.ts`), because they can't be reached through the
 * cloned `MonitoringSettingsState` the way monster's mirror fields can.
 */
function reconcileLiveMirror(state: MonitoringSettingsState): void {
  const active = state.loadouts.items.find(
    (item) => item.id === state.loadouts.activeId,
  );
  const target =
    state.liveMeter.profiles.find(
      (profile) => profile.id === active?.liveProfileId,
    ) ?? state.liveMeter.profiles[0]!;
  state.liveMeter.mirroredProfileId = target.id;
}

function reconcileMonsterMirror(state: MonitoringSettingsState): void {
  const monsterState = state.monsterMonitor;
  const mirroredIndex = monsterState.profiles.findIndex(
    (profile) => profile.id === monsterState.mirroredProfileId,
  );
  if (mirroredIndex !== -1) {
    monsterState.profiles[mirroredIndex] = {
      ...monsterState.profiles[mirroredIndex]!,
      ...normalizeMonsterProfileStyles(extractMonsterProfileData(monsterState)),
    };
  }

  const active = state.loadouts.items.find(
    (item) => item.id === state.loadouts.activeId,
  );
  const target =
    monsterState.profiles.find(
      (profile) => profile.id === active?.monsterProfileId,
    ) ?? monsterState.profiles[0]!;
  Object.assign(
    monsterState,
    deepCloneSettings(extractMonsterProfileData(target)),
  );
  monsterState.mirroredProfileId = target.id;
}

/**
 * Schema v7: DBM voice bindings used to compile without a DBM entry (the
 * DBM list is the alias map), so no page showed them. A binding now needs
 * its entry (`voice/association.ts`); each one gets a default-named entry
 * instead of being pruned, so what played keeps playing and can be removed.
 */
function adoptDbmVoiceEntries<M extends MonsterVoiceSlice>(monster: M): M {
  const aliases = ensureDbmAliases(monster.dbmAliases);
  const orphans = Object.keys(monster.dbmVoiceConfigs ?? {}).filter(
    (id) => Number.isInteger(Number(id)) && !aliases[id],
  );
  if (orphans.length === 0) return monster;
  for (const id of orphans) {
    aliases[id] = lookupDbmDefaultName(Number(id)) ?? `#${id}`;
  }
  return { ...monster, dbmAliases: aliases };
}

/**
 * Schema v7: a skill voice binding used to play only while its skill was
 * monitored on the cooldown HUD; the others sat silent in storage. Skill
 * bindings now form their own list, so the silent ones are dropped once
 * instead of starting to speak.
 */
function dropSilentSkillVoice(
  profile: SkillMonitorProfile,
): SkillMonitorProfile {
  const configs = profile.skillVoiceConfigs;
  if (!configs) return profile;
  const monitored = new Set(
    Array.isArray(profile.monitoredSkillIds) ? profile.monitoredSkillIds : [],
  );
  const kept = Object.fromEntries(
    Object.entries(configs).filter(([skillId]) =>
      monitored.has(Number(skillId)),
    ),
  );
  return Object.keys(kept).length === Object.keys(configs).length
    ? profile
    : { ...profile, skillVoiceConfigs: kept };
}

function adoptAllDbmVoiceEntries(
  state: MonsterMonitorState,
): MonsterMonitorState {
  return {
    ...adoptDbmVoiceEntries(state),
    profiles: (state.profiles ?? []).map((profile) =>
      adoptDbmVoiceEntries(profile),
    ),
  };
}

/**
 * Schema v9: the fantasy whitelist and aliases name a fantasy by its skill id
 * instead of its summon's monster id.
 */
function adoptAllLegacyFantasyFields(state: MonsterMonitorState): void {
  for (const monster of [state, ...(state.profiles ?? [])]) {
    adoptLegacyFantasyFields(monster as typeof monster & LegacyFantasyFields);
  }
}

/**
 * Schema v11: duty skills are chosen once for every class instead of per
 * class, and the teammate CD grid follows the game window, so its dragged
 * anchors are gone.
 */
function adoptAllTeammateCdChanges(state: MonsterMonitorState): void {
  for (const monster of [state, ...(state.profiles ?? [])]) {
    adoptTeammateDutySkills(monster);
    const positions = monster.overlayPositions as
      | Record<string, unknown>
      | undefined;
    delete positions?.["teammateCdSlotsFive"];
    delete positions?.["teammateCdSlotsTwenty"];
  }
}

/**
 * Schema v12: a profile keeps one buff priority list (each group's own list
 * joins it), and buff names are one global map: the monster page's own
 * names join the shared ones, where the player has not named the buff
 * there already.
 */
function adoptSingleBuffPriorityAndNames(state: MonitoringSettingsState): void {
  state.skillMonitor.profiles = state.skillMonitor.profiles.map(
    foldGroupBuffPriorities,
  );
  const monster = state.monsterMonitor as MonsterMonitorState & {
    buffAliases?: BuffAliasMap;
  };
  state.skillMonitor.buffAliases = {
    ...ensureBuffAliases(monster.buffAliases),
    ...ensureBuffAliases(state.skillMonitor.buffAliases),
  };
  delete monster.buffAliases;
}

type LegacyMonitoringState = MonitoringSettingsState & LegacyMonitoringSources;

function prepareMonitoringState(
  input: MonitoringSettingsState | MonitoringContent,
): LegacyMonitoringState {
  const state = deepCloneSettings(input) as LegacyMonitoringState;
  // The split-store starter check and style migrations both need the old
  // mirror's buff list represented as a panel before inspecting the profile.
  if (state.schemaVersion < 15)
    state.monsterMonitor = migrateBuffPanelState(state.monsterMonitor);
  return state;
}

export function reconcileMonitoringState(
  input: MonitoringSettingsState | MonitoringContent,
  maps?: LegacyMapPanels,
): MonitoringContent {
  return reconcileProfiles(prepareMonitoringState(input), maps);
}

function reconcileProfiles(
  state: LegacyMonitoringState,
  maps?: LegacyMapPanels,
): MonitoringContent {
  if (state.schemaVersion < 6) {
    state.monsterMonitor = migrateMonsterPanelState(state.monsterMonitor);
  }
  if (state.schemaVersion < 7) {
    state.monsterMonitor = adoptAllDbmVoiceEntries(state.monsterMonitor);
  }
  if (state.schemaVersion < 9) {
    adoptAllLegacyFantasyFields(state.monsterMonitor);
  }
  if (state.schemaVersion < 10) {
    // Text panels that already look like their page's default follow it;
    // must run before normalization treats a missing flag as "own style".
    state.skillMonitor.profiles =
      state.skillMonitor.profiles.map(adoptSkillTextStyles);
    state.monsterMonitor.profiles = state.monsterMonitor.profiles.map(
      adoptMonsterTextStyles,
    );
    Object.assign(
      state.monsterMonitor,
      adoptMonsterTextStyles(state.monsterMonitor),
    );
  }
  if (state.schemaVersion < 11) {
    adoptAllTeammateCdChanges(state.monsterMonitor);
  }
  if (state.schemaVersion < 15) {
    // 0.4.0 stamped split stores v14 without converting duration skills or
    // monster aliases. Finish those steps before stripping legacy fields.
    delete state.skillMonitor.activeProfileIndex;
    if (state.schemaVersion < 12 || "buffAliases" in state.monsterMonitor)
      adoptSingleBuffPriorityAndNames(state);
    migrateSkillDurationIdsToEntityDuration(state);
  }
  if (state.schemaVersion < 13) {
    // Text rows lost their name–value gap; a panel it used to widen keeps
    // that width.
    state.skillMonitor.profiles = state.skillMonitor.profiles.map((profile) =>
      mapSkillRowStyles(profile, adoptRowWidthsFromGaps),
    );
    state.monsterMonitor.profiles = state.monsterMonitor.profiles.map(
      (profile) => mapMonsterRowStyles(profile, adoptRowWidthsFromGaps),
    );
    Object.assign(
      state.monsterMonitor,
      mapMonsterRowStyles(
        pickMonsterRowStyles(state.monsterMonitor),
        adoptRowWidthsFromGaps,
      ),
    );
  }
  state.skillMonitor.buffIconOverrides = ensureBuffIconOverrides(
    state.skillMonitor.buffIconOverrides,
  );
  state.skillMonitor.buffComposites = ensureBuffComposites(
    state.skillMonitor.buffComposites,
  );
  state.skillMonitor.rowStyles = ensureRowStyles(state.skillMonitor.rowStyles);
  const compositeIds = buffCompositeIds(state.skillMonitor.buffComposites);
  // Voice bindings and buff alert rules live exactly as long as their
  // subject in the profile that holds them: prune each profile (and the
  // monster mirror) on its own. This also re-keys entity bindings written
  // before they were keyed by monster id. References to composites that no longer exist go the
  // same way. Idempotent, so every window can run it.
  const dropSilentSkills = state.schemaVersion < 7;
  state.skillMonitor.profiles = normalizeSkillProfiles(
    state.skillMonitor.profiles,
  ).map((profile) =>
    pruneSkillProfileAssociations(
      pruneUnknownCompositeRefs(
        dropSilentSkills ? dropSilentSkillVoice(profile) : profile,
        compositeIds,
      ),
      state.skillMonitor.buffComposites,
    ),
  );
  state.monsterMonitor.profiles = normalizeMonsterProfiles(
    state.monsterMonitor,
  ).map((profile) => pruneMonsterAssociations(profile));
  Object.assign(
    state.monsterMonitor,
    pruneMonsterAssociations(state.monsterMonitor),
  );
  state.liveMeter = normalizeLiveProfiles(state.liveMeter);
  state.skillDamage = normalizeSkillDamageState(state.skillDamage);
  state.loadouts = normalizeLoadouts(
    state.loadouts,
    state.skillMonitor.profiles,
    state.monsterMonitor.profiles,
    state.liveMeter.profiles,
    state.skillDamage.profiles,
  );
  reconcileMonsterMirror(state);
  reconcileLiveMirror(state);
  const next = separateLayouts(
    state,
    state.schemaVersion < 15,
    state.skillMonitor.rowStyles,
    maps,
  );
  next.skillMonitor.rowStyles = state.skillMonitor.rowStyles.map(
    ({ id, name, ...style }) => ({ id, name, ...rowStyleValues(style) }),
  );
  next.schemaVersion = CURRENT_MONITORING_SCHEMA_VERSION;
  return next;
}

/** Split stores predate the first consolidated schema. Keep their raw
 * profile fields until every applicable version step has run. */
export function migrateLegacyMonitoringState(
  sources: LegacyMonitoringSources,
  liveProfileData: LiveMeterProfileData,
  maps?: LegacyMapPanels,
  skillDamageFonts: SkillDamageFont[] = [],
): MonitoringContent {
  return migrateMonitoringStateIncrementally(
    {
      ...sources,
      schemaVersion: 0,
      liveMeter: { mirroredProfileId: "", profiles: [] },
      skillDamage: { profiles: [] },
    },
    isDefaultLiveMeterProfileData(liveProfileData)
      ? createReferenceLiveMeterProfileData()
      : liveProfileData,
    skillDamageFonts,
    maps,
  );
}

/** Give profiles that predate ids their final references before the v5
 * duration and v8 damage migrations walk the loadouts. */
function linkSplitProfiles(state: LegacyMonitoringState) {
  const { skillMonitor, monsterMonitor, loadouts } = state;
  const active = skillMonitor.activeProfileIndex;
  delete loadouts.schemaVersion;
  if (loadouts.items.length) return;

  if (!skillMonitor.profiles.length)
    skillMonitor.profiles = [createDefaultSkillMonitorProfile()];
  const seen = new Set<string>();
  for (const profile of skillMonitor.profiles)
    profile.id = nextUniqueId(profile.id, "skill", seen);
  if (!monsterMonitor.profiles.length)
    monsterMonitor.profiles = [createDefaultMonsterMonitorProfile()];
  const mirrored =
    monsterMonitor.profiles.find(
      (profile) => profile.id === monsterMonitor.mirroredProfileId,
    ) ?? monsterMonitor.profiles[0]!;
  monsterMonitor.mirroredProfileId = mirrored.id;

  const pristine = isPristineLegacyMonitoring(skillMonitor, monsterMonitor);
  if (pristine) {
    skillMonitor.profiles = skillMonitor.profiles.map(withReferenceHudColors);
    state.monsterMonitor = withReferenceMonsterHudColors(monsterMonitor);
  }
  state.loadouts = buildDefaultLoadouts(
    skillMonitor.profiles,
    mirrored.id,
    state.liveMeter.mirroredProfileId,
    "", // v8 assigns a damage profile to every loadout.
    active,
    pristine,
  );
  state.loadouts.firstRunPromptDismissed = !pristine;
}

/** Convert raw mirrors and slots before extraction can discard legacy flags. */
function migrateBuffPanelState(
  state: MonsterMonitorState,
): MonsterMonitorState {
  const style = createDefaultCustomPanelStyle();
  return {
    ...migrateMonsterBuffPanels(state, style),
    profiles: (state.profiles ?? []).map((p) =>
      migrateMonsterBuffPanels(p, style),
    ),
  };
}

function migrateMonsterPanelState(
  state: MonsterMonitorState,
): MonsterMonitorState {
  return {
    ...migrateLegacyMonsterPanels(state),
    profiles: (state.profiles ?? []).map(migrateLegacyMonsterPanels),
  };
}

/** The legacy store must supply legacy defaults until its data is converted. */
function createLegacyMonsterMonitorState(): MonsterMonitorState {
  const state = createDefaultMonsterMonitorState();
  const flags = {
    hateListEnabled: false,
    stunListEnabled: false,
    hpListEnabled: false,
  };
  Object.assign(state, flags);
  state.overlayVisibility.showHatePanel = true;
  for (const profile of state.profiles) {
    Object.assign(profile, flags);
    profile.overlayVisibility.showHatePanel = true;
  }
  return state;
}

/**
 * Upgrade the split stores and all consolidated versions in order.
 * v1 kept the skill/monster on/off switches and daily-scene
 * auto-hide as global fields and had no live-meter profile; v2 moves those
 * flags onto each profile and introduces a live-meter profile that every
 * existing loadout shares. v3 moves the (until then still global)
 * challenge-watch forbidden-damage list and appearance colors onto each
 * live-meter profile too. v4 adds the formerly-global history settings so
 * they switch and travel with the same profile. v5 removes the skill-monitor
 * "duration skills" and re-expresses them as monster-monitor entity-duration
 * entries on the loadout's monster profile. v8 moves the skill damage display
 * out of the monster profiles into loadout-linked skill damage profiles; its
 * uploaded fonts are pushed to `skillDamageFonts` for the font store.
 */
export function migrateMonitoringStateIncrementally(
  input: MonitoringSettingsState | MonitoringContent,
  liveProfileData: LiveMeterProfileData,
  skillDamageFonts: SkillDamageFont[] = [],
  maps?: LegacyMapPanels,
): MonitoringContent {
  const state = prepareMonitoringState(input);
  const fromSchemaVersion = state.schemaVersion;
  const legacySkillEnabled = state.skillMonitor.enabled ?? false;
  const legacySkillAutoHide = state.skillMonitor.autoHideInDailyScenes ?? false;
  delete state.skillMonitor.enabled;
  delete state.skillMonitor.autoHideInDailyScenes;

  state.skillMonitor.profiles = state.skillMonitor.profiles.map((profile) => ({
    ...profile,
    enabled: profile.enabled ?? legacySkillEnabled,
    autoHideInDailyScenes: profile.autoHideInDailyScenes ?? legacySkillAutoHide,
  }));

  // Monster profiles already carry enabled/autoHideInDailyScenes through the
  // mirror in v1; normalize any that are missing them.
  state.monsterMonitor.profiles = state.monsterMonitor.profiles.map(
    (profile) => ({
      ...profile,
      enabled: profile.enabled ?? state.monsterMonitor.enabled ?? false,
      autoHideInDailyScenes:
        profile.autoHideInDailyScenes ??
        state.monsterMonitor.autoHideInDailyScenes ??
        false,
    }),
  );

  if (fromSchemaVersion < 2) {
    // Schema v1 had no live-meter profile at all. Ignore any default
    // `liveMeter` injected by the current store shape and seed a single
    // profile from the legacy live stores (which, at this point, already
    // include `challengeWatch`/`appearance` — see below).
    const liveProfile: LiveMeterProfile = {
      ...deepCloneSettings(liveProfileData),
      id: generateProfileId("live"),
      name: "",
    };
    state.liveMeter = {
      mirroredProfileId: liveProfile.id,
      profiles: [liveProfile],
    };
    state.loadouts.items = state.loadouts.items.map((item) => ({
      ...item,
      liveProfileId: liveProfile.id,
    }));
    if (fromSchemaVersion < 1) linkSplitProfiles(state);
  }

  if (fromSchemaVersion < 3) {
    // Schema v2 already had (possibly several) live-meter profiles, but none
    // of them carry `challengeWatch`/`appearance` yet — backfill every
    // profile from the same legacy snapshot instead of only the mirror.
    state.liveMeter.profiles = state.liveMeter.profiles.map((profile) => ({
      ...profile,
      challengeWatch:
        profile.challengeWatch ??
        deepCloneSettings(liveProfileData.challengeWatch),
      appearance:
        profile.appearance ?? deepCloneSettings(liveProfileData.appearance),
    }));
  }

  if (fromSchemaVersion < 4) {
    // History settings used to live in seven global stores. The snapshot was
    // read before the monitoring store started, so seed every existing
    // profile with the user's current history preferences. Assign
    // unconditionally: the current default shape may already have injected an
    // empty `history` field into an older persisted profile.
    state.liveMeter.profiles = state.liveMeter.profiles.map((profile) => ({
      ...profile,
      history: deepCloneSettings(liveProfileData.history),
      columnLabels: normalizeDpsColumnLabels(
        profile.columnLabels ?? liveProfileData.columnLabels,
      ),
    }));
  }

  if (fromSchemaVersion < 8) {
    skillDamageFonts.push(...extractSkillDamageFromMonster(state));
  }

  return reconcileProfiles(state, maps);
}

type LegacySkillDurationProfile = SkillMonitorProfile & {
  monitoredSkillDurationIds?: number[];
  overlayVisibility: { showSkillDurationGroup?: boolean };
};

/** Schema v5 moved duration skills to the monster profile of each loadout. */
function migrateSkillDurationIdsToEntityDuration(
  state: MonitoringSettingsState,
): void {
  const idsBySkill = new Map<string, number[]>();
  for (const profile of state.skillMonitor
    .profiles as LegacySkillDurationProfile[]) {
    const ids = profile.monitoredSkillDurationIds;
    if (ids?.length) idsBySkill.set(profile.id, ids);
    delete profile.monitoredSkillDurationIds;
    delete profile.overlayVisibility?.showSkillDurationGroup;
  }
  if (!idsBySkill.size) return;

  const monster = state.monsterMonitor;
  const targets = new Map<
    string,
    Pick<MonsterMonitorProfile, "entityDurationEntries">
  >(monster.profiles.map((profile) => [profile.id, profile]));
  // Only pre-v5 mirrors lacked this field. For later versions the mirror
  // already has the player's latest edits and reconciliation saves it to the slot.
  const slot = targets.get(monster.mirroredProfileId);
  if (slot) {
    if (state.schemaVersion < 5)
      monster.entityDurationEntries = ensureEntityDurationEntries(
        slot.entityDurationEntries,
      );
    targets.set(monster.mirroredProfileId, monster);
  }

  for (const { skillProfileId, monsterProfileId } of state.loadouts.items) {
    const ids = idsBySkill.get(skillProfileId);
    const target = targets.get(monsterProfileId);
    if (!ids || !target) continue;
    const existing = ensureEntityDurationEntries(target.entityDurationEntries);
    const added = entriesFromLegacySkillDurationIds(ids, existing);
    if (added.length) target.entityDurationEntries = [...existing, ...added];
  }
}

/** Pushes the active loadout's live-meter profile into the live RuneStores. */
async function syncLiveMirrorToActiveLoadout(): Promise<void> {
  const { applyActiveLiveProfileToMirror } = await import(
    "./live-meter-profile.svelte.js"
  );
  applyActiveLiveProfileToMirror();
}

async function readLiveMirrorSnapshot(): Promise<LiveMeterProfileData> {
  const { extractLiveProfileData } = await import(
    "./live-meter-profile.svelte.js"
  );
  return extractLiveProfileData();
}

async function startLivePersistence(): Promise<void> {
  const { startLiveProfilePersistence } = await import(
    "./live-meter-profile.svelte.js"
  );
  startLiveProfilePersistence();
  await tick();
}

function createLegacyStores() {
  const options = {
    hooks: {
      error: (error: unknown) => {
        throw error;
      },
    },
    autoStart: false,
    save: false,
    saveOnChange: false,
    saveOnExit: false,
    sync: false,
  } as const;
  return {
    skillMonitor: new RuneStore<LegacySkillMonitorState>(
      "skillMonitor",
      {
        enabled: false,
        autoHideInDailyScenes: false,
        buffAliases: {},
        buffIconOverrides: {},
        buffComposites: [],
        rowStyles: [],
        profiles: [createDefaultSkillMonitorProfile()],
        activeProfileIndex: 0,
      },
      options,
    ),
    monsterMonitor: new RuneStore<MonsterMonitorState>(
      "monsterMonitor",
      createLegacyMonsterMonitorState(),
      options,
    ),
    loadouts: new RuneStore<LegacyLoadoutsState>(
      "loadouts",
      { ...createDefaultLoadoutsState(), schemaVersion: 0 },
      options,
    ),
  };
}

async function persistLayoutMigration(migrated: MonitoringContent) {
  const [legacy, oldFrame] = await Promise.all([
    getStoreState<Partial<HudDisplayPreferences>>("hudDisplayLayout"),
    getStoreState<{ frame?: StoredLayoutFrame }>("hudLayoutFrame"),
  ]);
  const next = migrateDeviceLayouts(migrated, legacy, oldFrame.frame ?? null);
  // Until the monitoring version is durable, retain every legacy source.
  // A retry replaces any partial index with a fresh copy from those sources.
  await saveMigrationSnapshot("hudDisplayLayout", {
    ...next,
    pendingPlacements: next.pendingPlacements ?? {},
    cleanupPending: true,
  });
  await saveMigrationSnapshot("monitoring", migrated);
  await finishLayoutMigration();
}

async function migrateSplitStores(
  liveProfileData: LiveMeterProfileData,
  skillDamageFonts: SkillDamageFont[],
  maps: LegacyMapPanels,
): Promise<MonitoringContent> {
  const legacy = createLegacyStores();
  try {
    await Promise.all([
      legacy.skillMonitor.start(),
      legacy.monsterMonitor.start(),
      legacy.loadouts.start(),
    ]);
    return migrateLegacyMonitoringState(
      {
        skillMonitor: legacy.skillMonitor.state,
        monsterMonitor: legacy.monsterMonitor.state,
        loadouts: legacy.loadouts.state,
      },
      liveProfileData,
      maps,
      skillDamageFonts,
    );
  } finally {
    await Promise.allSettled([
      legacy.skillMonitor.stop(),
      legacy.monsterMonitor.stop(),
      legacy.loadouts.stop(),
    ]);
  }
}

async function destroyMonitoringStores(): Promise<void> {
  const legacy = createLegacyStores();
  const stores = [
    SETTINGS.monitoring,
    legacy.skillMonitor,
    legacy.monsterMonitor,
    legacy.loadouts,
  ];
  const failures: string[] = [];
  for (const store of stores) {
    try {
      await store.stop();
    } catch (error) {
      console.warn(`[monitoring-settings] failed to stop ${store.id}`, error);
    }
    try {
      await store.destroy();
    } catch (error) {
      failures.push(
        `${store.id}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  if (failures.length > 0) {
    throw new Error(
      `failed to reset monitoring stores: ${failures.join("; ")}`,
    );
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function recoverAsMainWindow(
  originalError: unknown,
): Promise<MonitoringInitializationResult> {
  if (
    !canAttemptMonitoringRecovery(
      sessionStorage.getItem(RECOVERY_ATTEMPTED_SESSION_KEY),
    )
  ) {
    const message = errorMessage(originalError);
    throw new Error(message);
  }
  sessionStorage.setItem(RECOVERY_ATTEMPTED_SESSION_KEY, "1");

  try {
    const backupResult = await commands.backupFailedMonitoringStores();
    if (backupResult.status === "error") {
      throw new Error(String(backupResult.error));
    }
    const recoveryPath = backupResult.data;
    await destroyMonitoringStores();
    localStorage.setItem(RECOVERY_NOTICE_STORAGE_KEY, recoveryPath);
    return { status: "reload-required", recoveryPath };
  } catch (recoveryError) {
    const message = `initialization failed: ${errorMessage(originalError)}; recovery failed: ${errorMessage(recoveryError)}`;
    throw new Error(message);
  }
}

/** Read raw stores before starting any migration writer. Migrations hold
 * the backend store lock through the atomic replacement. No RuneStore
 * watcher can publish an old copy of an intermediate result. */
async function initializeMainStores(): Promise<MonitoringInitializationResult> {
  const stored =
    await getStoreState<Partial<MonitoringSettingsState>>("monitoring");
  const input = { ...createDefaultMonitoringSettingsState(), ...stored };
  if (input.schemaVersion > CURRENT_MONITORING_SCHEMA_VERSION)
    throw new Error("Monitoring settings require a newer version of the app");
  if (input.schemaVersion === CURRENT_MONITORING_SCHEMA_VERSION) {
    await finishLayoutMigration();
    let next: MonitoringContent;
    try {
      next = reconcileMonitoringState(input);
    } catch (error) {
      // Recovery is only for structurally invalid settings. A transient
      // I/O failure must never destroy the last readable copy.
      return recoverAsMainWindow(error);
    }
    if (!jsonSettingsEqual(stored, deepCloneSettings(next)))
      await saveMigrationSnapshot("monitoring", next);
    return { status: "ready" };
  }

  const snapshot = await commands.backupFailedMonitoringStores();
  if (snapshot.status === "error") throw new Error(String(snapshot.error));
  try {
    const legacyLiveProfileData = await readLiveMirrorSnapshot();
    legacyLiveProfileData.appearance =
      extractLegacyAppearanceFromAccessibility();
    const skillDamageFonts: SkillDamageFont[] = [];
    const maps = await getStoreState<LegacyMapPanels>("minimap");
    const migrated =
      input.schemaVersion < 1
        ? await migrateSplitStores(
            legacyLiveProfileData,
            skillDamageFonts,
            maps,
          )
        : migrateMonitoringStateIncrementally(
            input,
            legacyLiveProfileData,
            skillDamageFonts,
            maps,
          );
    if (skillDamageFonts.length) {
      const current = await getStoreState<{ fonts?: SkillDamageFont[] }>(
        "skillDamageFonts",
      );
      const fonts = mergeSkillDamageFonts(
        current.fonts ?? [],
        skillDamageFonts,
      );
      await saveMigrationSnapshot("skillDamageFonts", { fonts });
    }
    await persistLayoutMigration(migrated);
    return { status: "ready" };
  } catch (error) {
    throw new Error(`${errorMessage(error)} (backup: ${snapshot.data})`);
  }
}

async function initializeWindow(
  isMain: boolean,
): Promise<MonitoringInitializationResult> {
  if (!isMain) {
    const result = await waitForRemoteInitialization();
    if (result.status === "reload-required") return result;
  }
  await Promise.all([
    startAccessibilityStore(),
    startLiveMeterStores(),
    startHistoryRecordingStore(),
  ]);
  if (isMain) {
    const result = await initializeMainStores();
    if (result.status === "reload-required") return result;
  }
  await Promise.all([
    SETTINGS.minimap.start(),
    SETTINGS.hudDisplayLayout.start(),
    SETTINGS.monitoring.start(),
    startSkillDamageFontsStore(),
  ]);
  await syncLiveMirrorToActiveLoadout();
  await tick();
  if (isMain) await startLivePersistence();
  sessionStorage.removeItem(RECOVERY_ATTEMPTED_SESSION_KEY);
  return { status: "ready" };
}

let initializationPromise: Promise<MonitoringInitializationResult> | null =
  null;

export function initializeMonitoringSettings(): Promise<MonitoringInitializationResult> {
  initializationPromise ??= (async () => {
    const isMain = isMonitoringRecoveryAuthority(
      getCurrentWebviewWindow().label,
    );
    if (!isMain) return initializeWindow(false);
    let result: MonitoringInitializationResult;
    try {
      result = await initializeWindow(true);
    } catch (error) {
      await announceStartup({
        status: "error",
        message: errorMessage(error),
      }).catch(() => {});
      throw error;
    }
    await announceStartup(result);
    return result;
  })();
  return initializationPromise;
}
