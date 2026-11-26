import type { Loadout } from "./settings-store";

export type ProfilesToCollect = {
  skillProfileId: string | null;
  monsterProfileId: string | null;
  liveProfileId: string | null;
  damageProfileId: string | null;
};

/** The profile each part of a loadout points at; loadouts may share one. */
export const LOADOUT_PROFILE_FIELDS = {
  skill: "skillProfileId",
  monster: "monsterProfileId",
  live: "liveProfileId",
  damage: "damageProfileId",
} as const satisfies Record<string, keyof Loadout>;

export type LoadoutPart = keyof typeof LOADOUT_PROFILE_FIELDS;

/** The other loadouts pointing at one of `loadout`'s profiles in `parts`:
 * changing those profiles changes them too. */
export function loadoutsSharingProfiles(
  loadout: Loadout,
  parts: Iterable<LoadoutPart>,
  all: readonly Loadout[],
): Loadout[] {
  const fields = [...new Set(parts)].map(
    (part) => LOADOUT_PROFILE_FIELDS[part],
  );
  return all.filter(
    (item) =>
      item.id !== loadout.id &&
      fields.some((field) => item[field] === loadout[field]),
  );
}

export function profilesToCollectAfterLoadoutRemoval(
  removed: Loadout,
  remaining: Loadout[],
): ProfilesToCollect {
  return {
    skillProfileId: remaining.some(
      (item) => item.skillProfileId === removed.skillProfileId,
    )
      ? null
      : removed.skillProfileId,
    monsterProfileId: remaining.some(
      (item) => item.monsterProfileId === removed.monsterProfileId,
    )
      ? null
      : removed.monsterProfileId,
    liveProfileId: remaining.some(
      (item) => item.liveProfileId === removed.liveProfileId,
    )
      ? null
      : removed.liveProfileId,
    damageProfileId: remaining.some(
      (item) => item.damageProfileId === removed.damageProfileId,
    )
      ? null
      : removed.damageProfileId,
  };
}
