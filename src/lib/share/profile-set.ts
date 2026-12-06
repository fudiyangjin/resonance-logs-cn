/**
 * @file Reading a loadout into a `ProfileSet`, the empty set a new loadout
 * starts from, and the normalization every set goes through before it is
 * compared or written.
 */
import {
  collectProfileBuffIds,
  pruneUnknownCompositeRefs,
  type BuffComposite,
} from "$lib/buff-composites";
import { ensureCustomPanelGroups } from "$lib/custom-panel-utils";
import {
  adoptMonsterTextStyles,
  adoptSkillTextStyles,
} from "$lib/hud-text-style-inheritance";
import type { LoadoutExport } from "$lib/loadout-import";
import { getLiveProfileSnapshot } from "$lib/live-meter-profile.svelte.js";
import {
  getMonsterProfileSnapshot,
  normalizeMonsterProfileStyles,
} from "$lib/monster-monitor-profile.svelte.js";
import {
  createDefaultMonsterMonitorProfile,
  createReferenceLiveMeterProfileData,
  createReferenceMonsterMonitorProfile,
  createReferenceSkillMonitorProfile,
  deepCloneSettings,
  ensureBuffAliases,
  SETTINGS,
  type Loadout,
  type MonsterMonitorProfileData,
  type SkillMonitorProfile,
} from "$lib/settings-store";
import { skillDamageFonts } from "$lib/skill-damage-profile.svelte.js";
import {
  createDefaultSkillDamageProfileData,
  normalizeSkillDamageProfile,
  type SkillDamageFont,
  type SkillDamageProfileData,
} from "$lib/skill-damage-settings";
import { normalizeSkillProfile } from "$lib/skill-monitor-normalize";
import {
  adoptRowWidthsFromGaps,
  mapMonsterRowStyles,
  mapSkillRowStyles,
} from "$lib/row-style-refs";
import {
  pruneMonsterAssociations,
  pruneSkillProfileAssociations,
} from "$lib/profile-associations";
import type { ProfileSet } from "./types";

function withoutId<T extends { id: string }>(value: T): Omit<T, "id"> {
  const { id, ...rest } = value;
  void id;
  return rest;
}

function monsterData(
  profile: MonsterMonitorProfileData & { id?: string; name?: string },
): MonsterMonitorProfileData {
  const { id, name, ...rest } = profile;
  void id;
  void name;
  return rest;
}

function fontNames(fonts: readonly SkillDamageFont[]): Record<string, string> {
  return Object.fromEntries(fonts.map((font) => [font.id, font.name]));
}

/** The global data of this install that items reference. */
export function readGlobals(): ProfileSet["globals"] {
  return deepCloneSettings({
    composites: SETTINGS.skillMonitor.state.buffComposites ?? [],
    buffAliases: ensureBuffAliases(SETTINGS.skillMonitor.state.buffAliases),
    fontNames: fontNames(skillDamageFonts()),
    rowStyles: SETTINGS.skillMonitor.state.rowStyles ?? [],
  });
}

/** Deep copy of everything `loadout` uses; `null` when a profile is missing. */
export function readProfileSet(loadout: Loadout): ProfileSet | null {
  const skill = SETTINGS.skillMonitor.state.profiles.find(
    (profile) => profile.id === loadout.skillProfileId,
  );
  const monster = getMonsterProfileSnapshot(loadout.monsterProfileId);
  const live = getLiveProfileSnapshot(loadout.liveProfileId);
  const damage = SETTINGS.monitoring.state.skillDamage.profiles.find(
    (profile) => profile.id === loadout.damageProfileId,
  );
  if (!skill || !monster || !live) return null;
  const { id: _liveId, name: _liveName, ...liveData } = live;
  void _liveId;
  void _liveName;
  return normalizeProfileSet({
    name: loadout.name,
    linkedTalentStageCfgId: loadout.linkedTalentStageCfgId,
    skill: withoutId(deepCloneSettings(skill)),
    monster: monsterData(deepCloneSettings(monster)),
    live: deepCloneSettings(liveData),
    damage: damage
      ? withoutId(deepCloneSettings(damage))
      : createDefaultSkillDamageProfileData(),
    globals: readGlobals(),
  });
}

/**
 * A set with nothing monitored: the base an all-new loadout (and the scratch
 * set a bundle is unpacked into) starts from. Panel looks start from the
 * reference style, like any new loadout.
 */
export function emptyProfileSet(
  globals: ProfileSet["globals"] = {
    composites: [],
    buffAliases: {},
    fontNames: {},
  },
): ProfileSet {
  const skill = withoutId(createReferenceSkillMonitorProfile());
  skill.skillCdRegions = [];
  const monster = monsterData(createReferenceMonsterMonitorProfile());
  return {
    name: "",
    linkedTalentStageCfgId: null,
    skill,
    monster,
    live: createReferenceLiveMeterProfileData(),
    damage: { ...createDefaultSkillDamageProfileData(), groups: [] },
    globals: deepCloneSettings(globals),
  };
}

/** A set's skill profile as the full profile type the normalizers take. */
export function skillProfileOf(set: ProfileSet): SkillMonitorProfile {
  return { ...set.skill, id: "share" };
}

/**
 * Normalizes every profile of `set` the way the settings pages do, and drops
 * voice bindings and composite references nothing in the set supports.
 */
export function normalizeProfileSet(set: ProfileSet): ProfileSet {
  const knownComposites = new Set(
    set.globals.composites.map((composite: BuffComposite) => composite.id),
  );
  // Imported text panels get their `followBase` before normalization would
  // read a missing flag as "own style", and the width a large name–value
  // gap gave them before panels had a width.
  const skillProfile = normalizeSkillProfile(
    mapSkillRowStyles(
      adoptSkillTextStyles(skillProfileOf(set)),
      adoptRowWidthsFromGaps,
    ),
  );
  const withGroups: SkillMonitorProfile = {
    ...skillProfile,
    customPanelGroups: ensureCustomPanelGroups(skillProfile),
    inlineBuffEntries: [],
  };
  const skill = pruneSkillProfileAssociations(
    pruneUnknownCompositeRefs(withGroups, knownComposites),
    set.globals.composites,
  );
  const monster = pruneMonsterAssociations(
    normalizeMonsterProfileStyles({
      ...createMonsterDefaults(),
      ...mapMonsterRowStyles(
        adoptMonsterTextStyles(set.monster),
        adoptRowWidthsFromGaps,
      ),
    }),
  );
  const damage = normalizeSkillDamageProfile({
    ...set.damage,
    id: "share",
  }) as SkillDamageProfileData & { id?: string };
  delete damage.id;
  return {
    ...set,
    skill: withoutId(skill),
    monster,
    damage,
  };
}

function createMonsterDefaults(): MonsterMonitorProfileData {
  return monsterData(createDefaultMonsterMonitorProfile());
}

/**
 * A v2 loadout file (already parsed and migrated) as a set. v2 files carry
 * no composite buffs; references to composites this install has (the
 * player's own file) keep them, as importing such a file always did.
 */
export function profileSetFromLegacy(
  data: LoadoutExport,
  localComposites: readonly BuffComposite[] = [],
): {
  set: ProfileSet;
  fonts: SkillDamageFont[];
} {
  const set = emptyProfileSet();
  const referenced = collectProfileBuffIds({
    ...data.skillProfile,
    id: "share",
  });
  set.globals.composites = deepCloneSettings(
    localComposites.filter((composite) => referenced.has(composite.id)),
  );
  const { name: _liveName, ...live } = deepCloneSettings(data.liveProfile);
  void _liveName;
  set.name = data.name;
  set.linkedTalentStageCfgId = data.linkedTalentStageCfgId ?? null;
  set.skill = deepCloneSettings(data.skillProfile);
  set.monster = monsterData(deepCloneSettings(data.monsterProfile));
  set.live = live;
  // Like importing such a file today: no damage profile means the default.
  set.damage = data.damageProfile
    ? deepCloneSettings(data.damageProfile)
    : createDefaultSkillDamageProfileData();
  const fonts = deepCloneSettings(data.damageFonts ?? []);
  set.globals.fontNames = fontNames(fonts);
  return { set: normalizeProfileSet(set), fonts };
}
