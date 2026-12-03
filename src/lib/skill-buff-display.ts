/**
 * @file Edits of how a skill-monitor profile shows buffs as icons: the
 * individual picks and categories, the catch-all grid, the buff groups and
 * the pins. Pure `profile -> profile` functions; alert rules of buffs that
 * stop showing go with the write (`profile-associations.ts`).
 */
import {
  getBuffIdsByCategory,
  normalizeBuffCategoryKeys,
  type BuffCategoryKey,
} from "$lib/config/buff-name-table";
import { toggle, unique } from "$lib/list-ops";
import {
  createDefaultBuffGroup,
  type BuffGroup,
  type SkillMonitorProfile,
} from "$lib/settings-store";
import {
  ensureBuffGroup,
  ensureBuffGroups,
  ensureIndividualMonitorAllGroup,
} from "$lib/skill-monitor-normalize";

type Profile = SkillMonitorProfile;
export type BuffGroupLayout = Omit<
  BuffGroup,
  "id" | "name" | "buffIds" | "monitorAll" | "position"
>;

export function toggleIconBuff(profile: Profile, buffId: number): Profile {
  return {
    ...profile,
    monitoredBuffIds: toggle(profile.monitoredBuffIds ?? [], buffId),
  };
}

export function toggleIconCategory(
  profile: Profile,
  category: BuffCategoryKey,
): Profile {
  return {
    ...profile,
    monitoredBuffCategories: toggle(
      normalizeBuffCategoryKeys(profile.monitoredBuffCategories),
      category,
    ),
  };
}

/** Clears the individual picks; pins stay. */
export function clearIconPicks(profile: Profile): Profile {
  return { ...profile, monitoredBuffIds: [], monitoredBuffCategories: [] };
}

/** Pins `buffId` after the other pins, or unpins it. */
export function togglePinnedBuff(profile: Profile, buffId: number): Profile {
  return {
    ...profile,
    buffPriorityIds: toggle(unique(profile.buffPriorityIds ?? []), buffId),
  };
}

/** Turns the grid of "every other buff" (individual mode) on or off. Off
 * forgets its layout. */
export function setIconCatchAll(profile: Profile, on: boolean): Profile {
  if (!on) return { ...profile, individualMonitorAllGroup: null };
  if (ensureIndividualMonitorAllGroup(profile)) return profile;
  return {
    ...profile,
    individualMonitorAllGroup: {
      ...createDefaultBuffGroup("", 1),
      monitorAll: true,
    },
  };
}

export function patchIconCatchAll(
  profile: Profile,
  patch: Partial<BuffGroupLayout>,
): Profile {
  const group = ensureIndividualMonitorAllGroup(profile);
  if (!group) return profile;
  return {
    ...profile,
    individualMonitorAllGroup: {
      ...ensureBuffGroup({ ...group, ...patch }, 0),
      monitorAll: true,
    },
  };
}

function mapGroup(
  profile: Profile,
  groupId: string,
  update: (group: BuffGroup) => BuffGroup,
): Profile {
  return {
    ...profile,
    buffGroups: ensureBuffGroups(profile).map((group, index) =>
      group.id === groupId ? ensureBuffGroup(update(group), index) : group,
    ),
  };
}

export function addBuffGroup(profile: Profile): Profile {
  const groups = ensureBuffGroups(profile);
  return {
    ...profile,
    buffGroups: [...groups, createDefaultBuffGroup("", groups.length + 1)],
  };
}

export function removeBuffGroup(profile: Profile, groupId: string): Profile {
  return {
    ...profile,
    buffGroups: ensureBuffGroups(profile).filter(
      (group) => group.id !== groupId,
    ),
  };
}

export function patchBuffGroup(
  profile: Profile,
  groupId: string,
  patch: Partial<Omit<BuffGroup, "id">>,
): Profile {
  return mapGroup(profile, groupId, (group) => ({ ...group, ...patch }));
}

export function toggleBuffInGroup(
  profile: Profile,
  groupId: string,
  buffId: number,
): Profile {
  return mapGroup(profile, groupId, (group) => ({
    ...group,
    buffIds: toggle(group.buffIds, buffId),
  }));
}

/** Whether every buff of `category` sits in `group`. */
export function groupHasCategory(
  group: BuffGroup,
  category: BuffCategoryKey,
): boolean {
  const ids = getBuffIdsByCategory(category);
  return ids.length > 0 && ids.every((id) => group.buffIds.includes(id));
}

/** Adds every buff of `category` to the group, or removes them all when
 * the group already holds them all. */
export function toggleCategoryInGroup(
  profile: Profile,
  groupId: string,
  category: BuffCategoryKey,
): Profile {
  const ids = getBuffIdsByCategory(category);
  if (ids.length === 0) return profile;
  return mapGroup(profile, groupId, (group) => {
    if (!groupHasCategory(group, category)) {
      return { ...group, buffIds: unique([...group.buffIds, ...ids]) };
    }
    const remove = new Set(ids);
    return {
      ...group,
      buffIds: group.buffIds.filter((id) => !remove.has(id)),
    };
  });
}
