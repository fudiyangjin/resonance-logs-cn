import type {
  SkillProfileContent,
  MonsterProfileContent,
} from "./profile-content";
import { jsonSettingsEqual } from "./settings-equality";
import { skillContent, monsterContent } from "./profile-content";
import {
  createDefaultLiveMeterProfileData,
  createDefaultMonsterMonitorState,
  createDefaultSkillMonitorProfile,
  extractMonsterProfileData,
  omitProfileId,
  withReferenceHudColors,
  withReferenceMonsterHudColors,
  type LiveMeterProfileData,
  type Loadout,
  type MonsterMonitorState,
  type SkillMonitorState,
} from "./settings-store";
import {
  LEGACY_MONSTER_PANEL_KEYS,
  type LegacyMonsterPanelFlags,
} from "./monster-panel-migration";

function normalizeWithDefaults(value: unknown, defaults: unknown): unknown {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value) ||
    typeof defaults !== "object" ||
    defaults === null ||
    Array.isArray(defaults)
  ) {
    return value;
  }

  const source = value as Record<string, unknown>;
  const defaultRecord = defaults as Record<string, unknown>;
  const normalized: Record<string, unknown> = {};
  for (const key of new Set([
    ...Object.keys(defaultRecord),
    ...Object.keys(source),
  ])) {
    normalized[key] =
      key in source
        ? normalizeWithDefaults(source[key], defaultRecord[key])
        : defaultRecord[key];
  }
  return normalized;
}

function equalsDefaults(value: unknown, defaults: unknown): boolean {
  return jsonSettingsEqual(normalizeWithDefaults(value, defaults), defaults);
}

/**
 * Untouched: the neutral defaults, or those defaults on the default HUD
 * color scheme (what fresh installs and new profiles start with).
 */
export function isDefaultSkillMonitorProfile(
  profile: SkillProfileContent,
): boolean {
  const defaults = createDefaultSkillMonitorProfile();
  const neutral =
    "overlayPositions" in profile ? defaults : skillContent(defaults);
  const candidate = omitProfileId(profile);
  return (
    equalsDefaults(candidate, omitProfileId(neutral)) ||
    equalsDefaults(
      candidate,
      omitProfileId(
        "overlayPositions" in profile
          ? withReferenceHudColors(defaults)
          : skillContent(withReferenceHudColors(defaults)),
      ),
    )
  );
}

export function isDefaultMonsterMonitorProfile(
  profile: MonsterProfileContent,
): boolean {
  const original = createDefaultMonsterMonitorState().profiles[0]!;
  const defaults =
    "overlayPositions" in profile ? original : monsterContent(original);
  // Compare legacy settings against their original defaults, before collapsing
  // the switches. Otherwise a user's hidden custom setup could become a starter.
  if (LEGACY_MONSTER_PANEL_KEYS.some((key) => key in profile)) {
    Object.assign(defaults, {
      hateListEnabled: false,
      stunListEnabled: false,
      hpListEnabled: false,
    });
    defaults.overlayVisibility.showHatePanel = true;
  }
  const candidate = omitProfileId(profile);
  return (
    equalsDefaults(candidate, omitProfileId(defaults)) ||
    equalsDefaults(
      candidate,
      omitProfileId(withReferenceMonsterHudColors(defaults)),
    )
  );
}

/**
 * True when live-meter data still equals the neutral built-in defaults,
 * i.e. the user never touched the live meter (always the case on a fresh
 * install, where the legacy live stores only hold their defaults).
 */
export function isDefaultLiveMeterProfileData(
  data: LiveMeterProfileData,
): boolean {
  const defaults = createDefaultLiveMeterProfileData();
  return jsonSettingsEqual(normalizeWithDefaults(data, defaults), defaults);
}

export function isPristineLegacyMonitoring(
  skillMonitor: SkillMonitorState,
  monsterMonitor: MonsterMonitorState,
): boolean {
  if (skillMonitor.profiles.length !== 1) return false;
  if (!isDefaultSkillMonitorProfile(skillMonitor.profiles[0]!)) return false;

  const monsterDefaults = createDefaultMonsterMonitorState();
  if (monsterMonitor.profiles.length > 1) return false;
  if (
    monsterMonitor.profiles[0] &&
    !isDefaultMonsterMonitorProfile(monsterMonitor.profiles[0])
  ) {
    return false;
  }
  if (
    !jsonSettingsEqual(
      {
        enabled: monsterMonitor.enabled,
        autoHideInDailyScenes: monsterMonitor.autoHideInDailyScenes,
        // Stores from before schema v12 still carry the page's own names.
        buffAliases:
          (monsterMonitor as { buffAliases?: unknown }).buffAliases ?? {},
      },
      {
        enabled: monsterDefaults.enabled,
        autoHideInDailyScenes: monsterDefaults.autoHideInDailyScenes,
        buffAliases: {},
      },
    )
  ) {
    return false;
  }

  const mirrorProfile: MonsterProfileContent = {
    ...extractMonsterProfileData(monsterMonitor),
    id: "mirror",
    name: monsterMonitor.profiles[0]?.name ?? "",
  };
  for (const key of LEGACY_MONSTER_PANEL_KEYS) {
    if (key in monsterMonitor) {
      (mirrorProfile as MonsterProfileContent & LegacyMonsterPanelFlags)[key] =
        (monsterMonitor as MonsterMonitorState & LegacyMonsterPanelFlags)[
          key
        ] ?? false;
    }
  }
  return isDefaultMonsterMonitorProfile(mirrorProfile);
}

export function isReplaceableStarterLoadout(
  loadout: Loadout,
  skillProfile: SkillProfileContent | undefined,
  monsterProfile: MonsterProfileContent | undefined,
): boolean {
  return Boolean(
    loadout.starterPlaceholder &&
      skillProfile &&
      monsterProfile &&
      isDefaultSkillMonitorProfile(skillProfile) &&
      isDefaultMonsterMonitorProfile(monsterProfile),
  );
}
