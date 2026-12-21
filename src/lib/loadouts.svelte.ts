/**
 * @file Accessors for the top-level "loadout" concept: a named combination
 * of a skill-monitor, monster-monitor, live-meter and skill damage profile.
 * Switching the active loadout swaps the entire live monitoring setup
 * (skills/buffs, monster monitor, damage numbers and their voice bindings)
 * in one action.
 *
 * Monster-monitor profiles are "mirrored" into `SETTINGS.monsterMonitor`'s
 * top-level fields (see `monster-monitor-profile.svelte.ts`), so switching
 * the active monster profile is an explicit, imperative copy. Skill-monitor
 * and skill damage profiles are resolved on read (see
 * `skill-monitor-profile.svelte.ts`, `skill-damage-profile.svelte.ts`), so no
 * explicit action is needed for them here.
 */
import {
  SETTINGS,
  createReferenceSkillMonitorProfile,
  deepCloneSettings,
  generateProfileId,
  omitProfileId,
  type Loadout,
} from "./settings-store";
import {
  detachRowStyles,
  mapMonsterRowStyles,
  mapSkillRowStyles,
} from "./row-style-refs";
import {
  createMonsterProfile,
  getMonsterProfileSnapshot,
  normalizeMonsterProfileStyles,
  removeMonsterProfileById,
  switchMonsterProfile,
} from "./monster-monitor-profile.svelte.js";
import {
  createLiveProfile,
  getLiveProfileSnapshot,
  removeLiveProfileById,
  switchLiveProfile,
} from "./live-meter-profile.svelte.js";
import {
  createSkillDamageProfileSlot,
  getSkillDamageProfileSnapshot,
  removeSkillDamageProfileById,
  skillDamageFontsFor,
} from "./skill-damage-profile.svelte.js";
import type { LoadoutPreset } from "./config/loadout-presets";
import type { LoadoutExport } from "./loadout-import";
import { importLegacyLoadout } from "./share/legacy-import";
import { profilesToCollectAfterLoadoutRemoval } from "./loadout-lifecycle";
import { composeProfiles } from "./share/profile-layout";
import {
  initializeLayout,
  localLayout,
  saveLocalLayout,
  removeLayout,
  forgetProfileLayouts,
} from "./hud-layout/layouts.svelte";
import { skillContent } from "./profile-content";
import { normalizeSkillDamageProfile } from "./skill-damage-settings";
import { normalizeSkillProfile } from "./skill-monitor-normalize";
import { isReplaceableStarterLoadout } from "./starter-loadout";
import { t } from "$lib/i18n/index.svelte";

const _activeLoadout = $derived.by<Loadout | null>(() => {
  const items = SETTINGS.loadouts.state.items;
  if (items.length === 0) return null;
  return (
    items.find((item) => item.id === SETTINGS.loadouts.state.activeId) ??
    items[0] ??
    null
  );
});

export function activeLoadout(): Loadout | null {
  return _activeLoadout;
}

/** The player's loadouts (a preview's temporary loadout is not one). */
export function listLoadouts(): Loadout[] {
  return SETTINGS.loadouts.state.items;
}

export function findLoadout(id: string): Loadout | undefined {
  return SETTINGS.loadouts.state.items.find((item) => item.id === id);
}

/** Switches the active loadout, materializing its monster + live profiles into the mirror. */
export function switchLoadout(id: string): void {
  const target = findLoadout(id);
  if (!target) return;
  SETTINGS.loadouts.state.activeId = target.id;
  switchMonsterProfile(target.monsterProfileId);
  switchLiveProfile(target.liveProfileId);
}

function ensureUniqueLoadoutName(baseName: string): string {
  const existingNames = new Set(
    SETTINGS.loadouts.state.items.map((item) => item.name),
  );
  if (!existingNames.has(baseName)) return baseName;
  let index = 2;
  while (existingNames.has(`${baseName} (${index})`)) index += 1;
  return `${baseName} (${index})`;
}

/**
 * Creates a new loadout. If no skill/monster profile ids are supplied, a
 * brand-new profile of each kind is created for it (so the new loadout
 * starts fully independent rather than sharing another loadout's setup).
 */
export function createLoadout(options?: {
  name?: string;
  skillProfileId?: string;
  monsterProfileId?: string;
  liveProfileId?: string;
  damageProfileId?: string;
  linkedTalentStageCfgId?: number | null;
  activate?: boolean;
  copyLayoutFrom?: Loadout;
}): string {
  const skillState = SETTINGS.skillMonitor.state;
  const skillProfileId =
    options?.skillProfileId ??
    (() => {
      const profile = skillContent(createReferenceSkillMonitorProfile());
      skillState.profiles = [...skillState.profiles, profile];
      return profile.id;
    })();
  const monsterProfileId =
    options?.monsterProfileId ?? createMonsterProfile("");
  const liveProfileId = options?.liveProfileId ?? createLiveProfile("");
  const damageProfileId =
    options?.damageProfileId ?? createSkillDamageProfileSlot("");

  const id = generateProfileId("loadout");
  const name = ensureUniqueLoadoutName(
    options?.name?.trim() || t("loadout.defaults.new"),
  );
  const loadout: Loadout = {
    id,
    name,
    skillProfileId,
    monsterProfileId,
    liveProfileId,
    damageProfileId,
    starterPlaceholder: false,
    linkedTalentStageCfgId: options?.linkedTalentStageCfgId ?? null,
  };
  initializeLayout(loadout, options?.copyLayoutFrom);
  claimLegacyLayouts(loadout);
  SETTINGS.loadouts.state.items = [...SETTINGS.loadouts.state.items, loadout];

  if (options?.activate ?? true) {
    switchLoadout(id);
  }
  return id;
}

export function renameLoadout(id: string, name: string): void {
  const trimmed = name.trim();
  if (!trimmed) return;
  SETTINGS.loadouts.state.items = SETTINGS.loadouts.state.items.map((item) =>
    item.id === id
      ? { ...item, name: trimmed, starterPlaceholder: false }
      : item,
  );
}

/** Duplicates a loadout along with its own copies of the referenced profiles. */
export function duplicateLoadout(id: string): string | null {
  const source = findLoadout(id);
  if (!source) return null;

  const skillState = SETTINGS.skillMonitor.state;
  const sourceSkillProfile = skillState.profiles.find(
    (profile) => profile.id === source.skillProfileId,
  );
  const newSkillProfile = sourceSkillProfile
    ? // Deep-clone so the copy owns its nested arrays/objects instead of
      // aliasing the source profile's.
      {
        ...deepCloneSettings(sourceSkillProfile),
        id: generateProfileId("skill"),
      }
    : skillContent(createReferenceSkillMonitorProfile());
  skillState.profiles = [...skillState.profiles, newSkillProfile];

  const newMonsterProfileId = duplicateMonsterProfileFor(
    source.monsterProfileId,
  );
  const newLiveProfileId = duplicateLiveProfileFor(source.liveProfileId);
  const newDamageProfileId = createSkillDamageProfileSlot(
    "",
    getSkillDamageProfileSnapshot(source.damageProfileId),
  );

  return createLoadout({
    copyLayoutFrom: source,
    name: t("loadout.defaults.copyName", { name: source.name }),
    skillProfileId: newSkillProfile.id,
    monsterProfileId: newMonsterProfileId,
    liveProfileId: newLiveProfileId,
    damageProfileId: newDamageProfileId,
    activate: false,
  });
}

function duplicateMonsterProfileFor(sourceProfileId: string): string {
  return createMonsterProfile("", getMonsterProfileSnapshot(sourceProfileId));
}

function duplicateLiveProfileFor(sourceProfileId: string): string {
  return createLiveProfile("", getLiveProfileSnapshot(sourceProfileId));
}

/** Removes a loadout. Always keeps at least one loadout around. */
export function removeLoadout(id: string): void {
  const state = SETTINGS.loadouts.state;
  if (state.items.length <= 1) return;
  const removed = state.items.find((item) => item.id === id);
  if (!removed) return;
  const wasActive = state.activeId === id;
  state.items = state.items.filter((item) => item.id !== id);
  removeLayout(id);
  if (wasActive && state.items[0]) {
    switchLoadout(state.items[0].id);
  }

  const profilesToCollect = profilesToCollectAfterLoadoutRemoval(
    removed,
    state.items,
  );
  if (
    profilesToCollect.skillProfileId &&
    SETTINGS.skillMonitor.state.profiles.length > 1
  ) {
    SETTINGS.skillMonitor.state.profiles =
      SETTINGS.skillMonitor.state.profiles.filter(
        (profile) => profile.id !== profilesToCollect.skillProfileId,
      );
  }

  if (profilesToCollect.skillProfileId)
    forgetProfileLayouts("game", profilesToCollect.skillProfileId);
  if (profilesToCollect.monsterProfileId) {
    forgetProfileLayouts("monster", profilesToCollect.monsterProfileId);
    removeMonsterProfileById(profilesToCollect.monsterProfileId);
  }

  if (profilesToCollect.liveProfileId) {
    removeLiveProfileById(profilesToCollect.liveProfileId);
  }

  if (profilesToCollect.damageProfileId) {
    forgetProfileLayouts("damage", profilesToCollect.damageProfileId);
    removeSkillDamageProfileById(profilesToCollect.damageProfileId);
  }
}

/** Claim a v14 profile's unbound dynamic panels exactly once. Subsequent
 * owners share the content only. Never replace an existing local edit. */
function claimLegacyLayouts(loadout: Loadout) {
  const state = SETTINGS.loadouts.state;
  const pending = state.pendingLayouts;
  const devices = SETTINGS.hudDisplayLayout.state.pendingPlacements;
  if (!pending && !devices) return;
  for (const key of [
    "game:" + loadout.skillProfileId,
    "monster:" + loadout.monsterProfileId,
    "damage:" + loadout.damageProfileId,
  ]) {
    if (pending?.[key]) {
      const layout = (state.layoutsById[loadout.id] ??= { panels: {} });
      layout.panels = { ...pending[key], ...layout.panels };
      delete pending[key];
    }
    if (devices?.[key]) {
      const local = localLayout(loadout.id);
      saveLocalLayout(
        {
          ...local,
          placements: { ...devices[key], ...local.placements },
        },
        loadout.id,
      );
      delete devices[key];
    }
  }
}

/** Rebinding after deletion follows the same rules as the picker. If several
 * loadouts need the fallback, the active one gets first claim on its old layout. */
function bindLayoutProfile(
  matches: (loadout: Loadout) => boolean,
  binding: Partial<
    Pick<Loadout, "skillProfileId" | "monsterProfileId" | "damageProfileId">
  >,
) {
  const state = SETTINGS.loadouts.state;
  let first: Loadout | undefined;
  state.items = state.items.map((item) => {
    if (!matches(item)) return item;
    const next = { ...item, ...binding, starterPlaceholder: false };
    if (!first || item.id === state.activeId) first = next;
    return next;
  });
  if (first) claimLegacyLayouts(first);
}

export function setLoadoutSkillProfile(
  loadoutId: string,
  skillProfileId: string,
): void {
  bindLayoutProfile((item) => item.id === loadoutId, { skillProfileId });
}

export function setLoadoutMonsterProfile(
  loadoutId: string,
  monsterProfileId: string,
): void {
  bindLayoutProfile((item) => item.id === loadoutId, { monsterProfileId });
  if (SETTINGS.loadouts.state.activeId === loadoutId) {
    switchMonsterProfile(monsterProfileId);
  }
}

export function setLoadoutLiveProfile(
  loadoutId: string,
  liveProfileId: string,
): void {
  const state = SETTINGS.loadouts.state;
  state.items = state.items.map((item) =>
    item.id === loadoutId
      ? { ...item, liveProfileId, starterPlaceholder: false }
      : item,
  );
  if (state.activeId === loadoutId) {
    switchLiveProfile(liveProfileId);
  }
}

export function setLoadoutDamageProfile(
  loadoutId: string,
  damageProfileId: string,
): void {
  bindLayoutProfile((item) => item.id === loadoutId, { damageProfileId });
}

/**
 * Binds a loadout to a talent branch. A cfg id may be held by at most one
 * loadout, so binding clears any other holder; `null` unbinds.
 */
export function setLoadoutLinkedTalentStage(
  loadoutId: string,
  cfgId: number | null,
): void {
  SETTINGS.loadouts.state.items = SETTINGS.loadouts.state.items.map((item) => {
    if (item.id === loadoutId) {
      return { ...item, linkedTalentStageCfgId: cfgId };
    }
    if (cfgId !== null && item.linkedTalentStageCfgId === cfgId) {
      return { ...item, linkedTalentStageCfgId: null };
    }
    return item;
  });
}

/** Removes a monster profile, re-pointing any loadouts that referenced it. */
export function removeMonsterProfileEverywhere(monsterProfileId: string): void {
  const fallbackId = removeMonsterProfileById(monsterProfileId);
  if (!fallbackId) return;
  forgetProfileLayouts("monster", monsterProfileId);
  const state = SETTINGS.loadouts.state;
  bindLayoutProfile((item) => item.monsterProfileId === monsterProfileId, {
    monsterProfileId: fallbackId,
  });
  if (
    findLoadout(state.activeId)?.monsterProfileId === fallbackId &&
    SETTINGS.monsterMonitor.state.mirroredProfileId !== fallbackId
  ) {
    switchMonsterProfile(fallbackId);
  }
}

/** Removes a skill profile, re-pointing any loadouts that referenced it. */
export function removeSkillProfileEverywhere(skillProfileId: string): void {
  const skillState = SETTINGS.skillMonitor.state;
  if (skillState.profiles.length <= 1) return;
  const remaining = skillState.profiles.filter(
    (profile) => profile.id !== skillProfileId,
  );
  skillState.profiles = remaining;
  forgetProfileLayouts("game", skillProfileId);
  const fallbackId = remaining[0]!.id;

  bindLayoutProfile((item) => item.skillProfileId === skillProfileId, {
    skillProfileId: fallbackId,
  });
}

/** Removes a live-meter profile, re-pointing any loadouts that referenced it. */
export function removeLiveProfileEverywhere(liveProfileId: string): void {
  const fallbackId = removeLiveProfileById(liveProfileId);
  if (!fallbackId) return;
  const state = SETTINGS.loadouts.state;
  state.items = state.items.map((item) =>
    item.liveProfileId === liveProfileId
      ? { ...item, liveProfileId: fallbackId, starterPlaceholder: false }
      : item,
  );
  if (
    findLoadout(state.activeId)?.liveProfileId === fallbackId &&
    SETTINGS.monitoring.state.liveMeter.mirroredProfileId !== fallbackId
  ) {
    switchLiveProfile(fallbackId);
  }
}

/** Removes a skill damage profile, re-pointing any loadouts that referenced it. */
export function removeDamageProfileEverywhere(damageProfileId: string): void {
  const fallbackId = removeSkillDamageProfileById(damageProfileId);
  if (!fallbackId) return;
  forgetProfileLayouts("damage", damageProfileId);
  bindLayoutProfile((item) => item.damageProfileId === damageProfileId, {
    damageProfileId: fallbackId,
  });
}

/** Creates a brand-new loadout (with its own fresh profiles) from a built-in preset. */
export function createLoadoutFromPreset(preset: LoadoutPreset): string {
  // On a fresh install there is exactly one untouched auto-created loadout;
  // replace it with the preset instead of leaving a confusing empty entry.
  const items = SETTINGS.loadouts.state.items;
  const onlyLoadout = items.length === 1 ? items[0] : undefined;
  const replaceableDefaultId =
    onlyLoadout && isStarterPlaceholderUntouched(onlyLoadout)
      ? onlyLoadout.id
      : null;

  const newId = materializeLoadout(preset.data, preset.name, true);

  if (replaceableDefaultId) {
    removeLoadout(replaceableDefaultId);
  }
  return newId;
}

function materializeLoadout(
  data: LoadoutExport,
  name: string,
  activate: boolean,
): string {
  return importLegacyLoadout(data, { name, activate });
}

/**
 * A loadout counts as "untouched" when its skill profile still has no
 * monitored skills/buffs/groups — i.e. the user never configured it.
 */
function isStarterPlaceholderUntouched(loadout: Loadout): boolean {
  const skillProfile = SETTINGS.skillMonitor.state.profiles.find(
    (profile) => profile.id === loadout.skillProfileId,
  );
  const monsterProfile = getMonsterProfileSnapshot(loadout.monsterProfileId);
  return isReplaceableStarterLoadout(loadout, skillProfile, monsterProfile);
}

/**
 * Heuristic for "this is a brand-new install that hasn't configured
 * anything yet": exactly one (auto-created) loadout whose skill profile is
 * still untouched. Used to offer the starter-preset picker once.
 */
export function shouldShowFirstRunPrompt(): boolean {
  const state = SETTINGS.loadouts.state;
  if (state.firstRunPromptDismissed) return false;
  if (state.items.length !== 1) return false;
  const only = state.items[0];
  if (!only) return false;
  return isStarterPlaceholderUntouched(only);
}

export function dismissFirstRunPrompt(): void {
  SETTINGS.loadouts.state.firstRunPromptDismissed = true;
}

export function exportLoadout(id: string): LoadoutExport | null {
  const loadout = findLoadout(id);
  if (!loadout) return null;
  const skillProfile = SETTINGS.skillMonitor.state.profiles.find(
    (profile) => profile.id === loadout.skillProfileId,
  );
  const monsterProfile = getMonsterProfileSnapshot(loadout.monsterProfileId);
  const liveProfile = getLiveProfileSnapshot(loadout.liveProfileId);
  const damageProfile = getSkillDamageProfileSnapshot(loadout.damageProfileId);
  if (!skillProfile || !monsterProfile || !liveProfile) return null;

  // Shared row styles stay on this install: panels following one carry
  // the values they draw with.
  const detach = detachRowStyles(SETTINGS.skillMonitor.state.rowStyles ?? []);
  // Profiles created before certain fields existed (e.g. the overlay
  // text-style toggles) never got them backfilled on disk — normalize here
  // so exports are always importable, including by the same schema this
  // process is running.
  const skill = normalizeSkillProfile(deepCloneSettings(skillProfile));
  const portable = composeProfiles(loadout, {
    skill,
    monster: normalizeMonsterProfileStyles(monsterProfile),
    damage: omitProfileId(
      normalizeSkillDamageProfile({
        ...damageProfile,
        id: loadout.damageProfileId,
      }),
    ),
  });
  return {
    kind: "resonance-logs-loadout",
    version: 2,
    name: loadout.name,
    linkedTalentStageCfgId: loadout.linkedTalentStageCfgId,
    skillProfile: omitProfileId(mapSkillRowStyles(portable.skill, detach)),
    monsterProfile: omitProfileId(
      mapMonsterRowStyles(portable.monster, detach),
    ),
    liveProfile: omitProfileId(liveProfile),
    damageProfile: portable.damage,
    damageFonts: skillDamageFontsFor(damageProfile),
  };
}

/** Imports a previously-exported loadout, generating fresh ids for its profiles. */
export function importLoadout(data: LoadoutExport): string {
  return materializeLoadout(data, data.name, false);
}
