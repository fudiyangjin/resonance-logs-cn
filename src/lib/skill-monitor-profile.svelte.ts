import {
  buffCompositeIds,
  pruneUnknownCompositeRefs,
  type BuffComposite,
} from "./buff-composites";
import {
  SETTINGS,
  createDefaultSkillMonitorProfile,
  createReferenceSkillMonitorProfile,
  generateProfileId,
} from "$lib/settings-store";
import { activeLoadout, setLoadoutSkillProfile } from "$lib/loadouts.svelte.js";
import { skillContent, type SkillProfileContent } from "$lib/profile-content";
import {
  copyLayer,
  pruneCompositeLayouts,
} from "$lib/hud-layout/layouts.svelte";
import { reconcileGroups, skillGroups } from "./hud-layout/groups";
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
  profile: SkillProfileContent,
  profiles: readonly SkillProfileContent[],
): string {
  return t("skillMonitor.profile.copyName", {
    name: profileDisplayName(
      "skill",
      profile.name,
      profiles.findIndex((item) => item.id === profile.id),
    ),
  });
}

function resolveActiveIndex(profiles: SkillProfileContent[]): number {
  if (profiles.length === 0) return -1;
  const targetId = activeLoadout()?.skillProfileId;
  const index = profiles.findIndex((profile) => profile.id === targetId);
  return index !== -1 ? index : 0;
}

const _activeProfile = $derived.by(() => {
  const profiles = SETTINGS.skillMonitor.state.profiles;
  const index = resolveActiveIndex(profiles);
  return index === -1 ? null : (profiles[index] ?? null);
});

export function activeProfile(): SkillProfileContent | null {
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

export function activeProfileOrDefault(): SkillProfileContent {
  return _activeProfile ?? skillContent(createDefaultSkillMonitorProfile());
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
  const source = activeLoadout();
  const next = prepareSkillProfileEdit(
    profiles,
    SETTINGS.loadouts.state.items,
    source?.id ?? "",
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
    if (source && linked) {
      copyLayer(source, linked, "game");
      setLoadoutSkillProfile(context.loadoutId, linked.skillProfileId);
    }
  }
  return true;
}

/**
 * The write path for the active skill profile. Voice bindings whose subject
 * the update dissociated (an unmonitored skill, a removed counter rule) go
 * in the same write — only this profile's, never another loadout's.
 */
export function updateActiveProfile(
  updater: (profile: SkillProfileContent) => SkillProfileContent,
  options?: { createDefaultIfEmpty?: boolean },
): void {
  const state = SETTINGS.skillMonitor.state;
  const profiles = state.profiles;
  if (profiles.length === 0) {
    if (options?.createDefaultIfEmpty) {
      state.profiles = [skillContent(createReferenceSkillMonitorProfile())];
    }
    return;
  }
  const index = resolveActiveIndex(profiles);
  const profile = profiles[index];
  if (!profile) return;
  const next = pruneSkillProfileAssociations(
    updater(profile),
    state.buffComposites,
  );
  const owner = activeLoadout();
  if (owner) reconcileGroups(owner, skillGroups(profile), skillGroups(next));
  if (profile !== next) state.profiles[index] = next;
}

/** `updateActiveProfile` for settings pages: an install without any
 * profile gets one to hold the edit. */
export function editActiveSkillProfile(
  updater: (profile: SkillProfileContent) => SkillProfileContent,
): void {
  updateActiveProfile(updater, { createDefaultIfEmpty: true });
}

/** Stores `next` and drops from every profile what it no longer
 * supports: references to removed composites, the voice bindings of
 * members that left. Profiles are written only when one changed. */
export function commitComposites(next: BuffComposite[]) {
  const state = SETTINGS.skillMonitor.state;
  const ids = buffCompositeIds(next);
  if (state.buffComposites.some((item) => !ids.has(item.id)))
    pruneCompositeLayouts(ids);
  state.buffComposites = next;
  const profiles = state.profiles.map((profile) =>
    pruneSkillProfileAssociations(
      pruneUnknownCompositeRefs(profile, ids),
      next,
    ),
  );
  if (profiles.some((profile, index) => profile !== state.profiles[index])) {
    state.profiles = profiles;
  }
}
