import {
  SETTINGS,
  createDefaultSkillMonitorProfile,
  createReferenceSkillMonitorProfile,
  generateProfileId,
  type SkillMonitorProfile,
} from "$lib/settings-store";
import { activeLoadout, setLoadoutSkillProfile } from "$lib/loadouts.svelte.js";
import { pruneSkillProfileAssociations } from "$lib/profile-associations";
import { getClassConfigs } from "$lib/skill-mappings";
import {
  prepareSkillProfileEdit,
  uniqueSkillProfileCopyName,
  type SkillProfileEditContext,
} from "$lib/skill-profile-class";
import { t } from "$lib/i18n/index.svelte";
import { profileDisplayName } from "$lib/profile-switcher-utils";

/** Name offered for a private copy of `profile` ("… (copy)"). */
export function skillProfileCopyName(
  profile: SkillMonitorProfile,
  profiles: readonly SkillMonitorProfile[],
): string {
  return t("skillMonitor.profile.copyName", {
    name: profileDisplayName(
      "skill",
      profile.name,
      profiles.findIndex((item) => item.id === profile.id),
    ),
  });
}

function resolveActiveIndex(profiles: SkillMonitorProfile[]): number {
  if (profiles.length === 0) return -1;
  const targetId = activeLoadout()?.skillProfileId;
  const index = profiles.findIndex((profile) => profile.id === targetId);
  return index !== -1 ? index : 0;
}

const _activeProfileIndex = $derived.by(() => {
  const profiles = SETTINGS.skillMonitor.state.profiles;
  return Math.max(0, resolveActiveIndex(profiles));
});

const _activeProfile = $derived.by(() => {
  const profiles = SETTINGS.skillMonitor.state.profiles;
  const index = resolveActiveIndex(profiles);
  return index === -1 ? null : (profiles[index] ?? null);
});

/**
 * @deprecated Kept only so existing `{#key}` blocks keyed off the active
 * profile keep re-rendering when it changes. Prefer `activeProfile()?.id`
 * for new code.
 */
export function clampedProfileIndex(): number {
  return _activeProfileIndex;
}

export function activeProfile(): SkillMonitorProfile | null {
  return _activeProfile;
}

export function renameSkillProfile(id: string, name: string): void {
  const trimmed = name.trim();
  if (!trimmed) return;
  const state = SETTINGS.skillMonitor.state;
  state.profiles = state.profiles.map((profile) =>
    profile.id === id ? { ...profile, name: trimmed } : profile,
  );
}

export function activeProfileOrDefault(): SkillMonitorProfile {
  return _activeProfile ?? createDefaultSkillMonitorProfile();
}

/** Shared write path for a confirmed class change or a private copy. */
export function editSkillProfileClass(
  context: SkillProfileEditContext,
  classKey: string,
  copyName?: string,
): boolean {
  if (!getClassConfigs().some((config) => config.classKey === classKey))
    return false;
  const profiles = SETTINGS.skillMonitor.state.profiles;
  const next = prepareSkillProfileEdit(
    profiles,
    SETTINGS.loadouts.state.items,
    activeLoadout()?.id ?? "",
    context,
    classKey,
    SETTINGS.skillMonitor.state.buffComposites,
    copyName === undefined
      ? undefined
      : {
          id: generateProfileId("skill"),
          name: uniqueSkillProfileCopyName(copyName, profiles),
        },
  );
  if (!next) return false;
  SETTINGS.skillMonitor.state.profiles = next.profiles;
  if (copyName !== undefined) {
    const linked = next.loadouts.find((item) => item.id === context.loadoutId);
    if (linked)
      setLoadoutSkillProfile(context.loadoutId, linked.skillProfileId);
  }
  return true;
}

/**
 * The write path for the active skill profile. Voice bindings whose subject
 * the update dissociated (an unmonitored skill, a removed counter rule) go
 * in the same write — only this profile's, never another loadout's.
 */
export function updateActiveProfile(
  updater: (profile: SkillMonitorProfile) => SkillMonitorProfile,
  options?: { createDefaultIfEmpty?: boolean },
): void {
  const state = SETTINGS.skillMonitor.state;
  const profiles = state.profiles;
  if (profiles.length === 0) {
    if (options?.createDefaultIfEmpty) {
      state.profiles = [createReferenceSkillMonitorProfile()];
    }
    return;
  }
  const index = resolveActiveIndex(profiles);
  const resolvedIndex = index === -1 ? 0 : index;
  state.profiles = profiles.map((profile, i) =>
    i === resolvedIndex
      ? pruneSkillProfileAssociations(updater(profile), state.buffComposites)
      : profile,
  );
}

/** `updateActiveProfile` for settings pages: an install without any
 * profile gets one to hold the edit. */
export function editActiveSkillProfile(
  updater: (profile: SkillMonitorProfile) => SkillMonitorProfile,
): void {
  updateActiveProfile(updater, { createDefaultIfEmpty: true });
}
