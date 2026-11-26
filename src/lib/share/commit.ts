/**
 * @file Writing an applied plan into the settings.
 *
 * Profiles are replaced whole, through the mirror for the active loadout, so
 * an import is one write per profile instead of one per changed field, and
 * only the profiles the import changed are written.
 */
import { createLoadout, findLoadout } from "$lib/loadouts.svelte.js";
import {
  createLiveProfile,
  replaceLiveProfileData,
} from "$lib/live-meter-profile.svelte.js";
import {
  createMonsterProfile,
  replaceMonsterProfileData,
} from "$lib/monster-monitor-profile.svelte.js";
import {
  deepCloneSettings,
  generateProfileId,
  SETTINGS,
  type Loadout,
} from "$lib/settings-store";
import {
  addSkillDamageFonts,
  createSkillDamageProfileSlot,
  pruneUnusedSkillDamageFonts,
  replaceSkillDamageProfileData,
  skillDamageFonts,
} from "$lib/skill-damage-profile.svelte.js";
import {
  createDefaultSkillDamageProfileData,
  skillDamageFontId,
  type SkillDamageFont,
} from "$lib/skill-damage-settings";
import { t } from "$lib/i18n/index.svelte";
import type { LoadoutPart } from "$lib/loadout-lifecycle";
import { canonical } from "./plan";
import { emptyProfileSet, readGlobals, readProfileSet } from "./profile-set";
import type { ProfileSet } from "./types";

export type ImportTarget =
  | { mode: "merge"; loadoutId: string }
  | { mode: "new" };

/** The set an import is planned against. */
export function readTargetSet(target: ImportTarget): ProfileSet | null {
  if (target.mode === "new") return emptyProfileSet(readGlobals());
  const loadout = findLoadout(target.loadoutId);
  return loadout ? readProfileSet(loadout) : null;
}

/**
 * Local ids for the fonts damage groups name: the bundled font when the
 * bundle carries it (its id is recomputed from content), else a local font of
 * the same name.
 */
export function fontResolver(bundleFonts: readonly SkillDamageFont[]) {
  const bundled = new Map(bundleFonts.map((font) => [font.id, font]));
  const added = new Map<string, SkillDamageFont>();
  return {
    resolve(fontId: string | null, fontName: string | null): string | null {
      const font = fontId ? bundled.get(fontId) : undefined;
      if (font) {
        const id = skillDamageFontId(font.dataUrl);
        added.set(id, { id, name: font.name, dataUrl: font.dataUrl });
        return id;
      }
      const local = skillDamageFonts();
      if (fontId && local.some((item) => item.id === fontId)) return fontId;
      return fontName
        ? (local.find((item) => item.name === fontName)?.id ?? null)
        : null;
    },
    /** Bundled fonts `set` uses, to store with the import. */
    fontsFor(set: ProfileSet): SkillDamageFont[] {
      const used = new Set(
        set.damage.groups.flatMap((group) =>
          group.fontId ? [group.fontId] : [],
        ),
      );
      return [...added.values()].filter((font) => used.has(font.id));
    },
  };
}

function writeGlobals(globals: ProfileSet["globals"]): void {
  const skill = SETTINGS.skillMonitor.state;
  const monster = SETTINGS.monsterMonitor.state;
  if (canonical(skill.buffComposites ?? []) !== canonical(globals.composites)) {
    skill.buffComposites = deepCloneSettings(globals.composites);
  }
  if (canonical(skill.buffAliases) !== canonical(globals.skillBuffAliases)) {
    skill.buffAliases = deepCloneSettings(globals.skillBuffAliases);
  }
  if (
    canonical(monster.buffAliases) !== canonical(globals.monsterBuffAliases)
  ) {
    monster.buffAliases = deepCloneSettings(globals.monsterBuffAliases);
  }
}

const PARTS: readonly LoadoutPart[] = ["skill", "monster", "live", "damage"];

/** The parts of a loadout whose profile differs between `before` and `after`. */
export function changedParts(
  before: ProfileSet | null,
  after: ProfileSet,
): LoadoutPart[] {
  if (!before) return [...PARTS];
  return PARTS.filter(
    (part) => canonical(before[part]) !== canonical(after[part]),
  );
}

function writeSet(loadout: Loadout, set: ProfileSet): void {
  const changed = new Set(changedParts(readProfileSet(loadout), set));
  if (changed.has("skill")) {
    const skillState = SETTINGS.skillMonitor.state;
    skillState.profiles = skillState.profiles.map((profile) =>
      profile.id === loadout.skillProfileId
        ? {
            ...deepCloneSettings(set.skill),
            id: profile.id,
            name: profile.name,
          }
        : profile,
    );
  }
  if (changed.has("monster")) {
    replaceMonsterProfileData(loadout.monsterProfileId, set.monster);
  }
  if (changed.has("live"))
    replaceLiveProfileData(loadout.liveProfileId, set.live);
  if (changed.has("damage")) {
    replaceSkillDamageProfileData(loadout.damageProfileId, set.damage);
  }
}

export type NewLoadoutOptions = {
  /** Spec binding of the new loadout (a preset grants its own). */
  linkedTalentStageCfgId?: number | null;
  activate?: boolean;
};

/** Stores `draft` (the applied plan); returns the loadout it went into. */
export function commitImport(
  target: ImportTarget,
  draft: ProfileSet,
  fonts: readonly SkillDamageFont[],
  options: NewLoadoutOptions = {},
): { loadoutId: string } | null {
  addSkillDamageFonts(fonts);
  if (target.mode === "merge") {
    const loadout = findLoadout(target.loadoutId);
    if (!loadout) return null;
    writeSet(loadout, draft);
    writeGlobals(draft.globals);
    pruneUnusedSkillDamageFonts();
    return { loadoutId: loadout.id };
  }

  // Globals first: activating the new loadout reads its composites.
  writeGlobals(draft.globals);
  const loadoutId = createLoadoutFromSet(draft, options);
  pruneUnusedSkillDamageFonts();
  return { loadoutId };
}

/** A new loadout holding `set` in profiles of its own. */
function createLoadoutFromSet(
  set: ProfileSet,
  options: NewLoadoutOptions = {},
): string {
  const skillProfile = {
    ...deepCloneSettings(set.skill),
    id: generateProfileId("skill"),
    name: "",
  };
  SETTINGS.skillMonitor.state.profiles = [
    ...SETTINGS.skillMonitor.state.profiles,
    skillProfile,
  ];
  return createLoadout({
    name: set.name.trim() || t("loadout.defaults.new"),
    skillProfileId: skillProfile.id,
    monsterProfileId: createMonsterProfile("", set.monster),
    liveProfileId: createLiveProfile("", set.live),
    // Like a loadout made in the app, one the import brought no damage-number
    // groups to starts with the default group.
    damageProfileId: createSkillDamageProfileSlot(
      "",
      set.damage.groups.length > 0
        ? set.damage
        : {
            ...set.damage,
            groups: createDefaultSkillDamageProfileData().groups,
          },
    ),
    linkedTalentStageCfgId: options.linkedTalentStageCfgId ?? null,
    activate: options.activate ?? false,
  });
}
