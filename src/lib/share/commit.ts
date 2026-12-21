import { commitComposites } from "../skill-monitor-profile.svelte";
/**
 * @file Writing an applied plan into the settings.
 *
 * Profiles are replaced whole, through the mirror for the active loadout, so
 * an import is one write per profile instead of one per changed field, and
 * only the profiles the import changed are written.
 */
import { createLoadout, findLoadout } from "$lib/loadouts.svelte.js";
import { reconcileGroups, skillGroups } from "../hud-layout/groups";
import { writeProfileLayout } from "./profile-layout";
import { skillContent, monsterContent } from "../profile-content";
import { damageContent } from "../skill-damage-settings";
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

export function writeGlobals(globals: ProfileSet["globals"]): void {
  const skill = SETTINGS.skillMonitor.state;
  if (canonical(skill.buffComposites ?? []) !== canonical(globals.composites)) {
    commitComposites(deepCloneSettings(globals.composites));
  }
  if (canonical(skill.buffAliases) !== canonical(globals.buffAliases)) {
    skill.buffAliases = deepCloneSettings(globals.buffAliases);
  }
}

const PARTS: readonly LoadoutPart[] = ["skill", "monster", "live", "damage"];

/** Shared profile changes only. Geometry is stored with the loadout. */
export function changedParts(
  before: ProfileSet | null,
  after: ProfileSet,
): LoadoutPart[] {
  if (!before) return [...PARTS];
  function content(set: ProfileSet, part: LoadoutPart) {
    switch (part) {
      case "skill":
        return skillContent(set.skill);
      case "monster":
        return monsterContent(set.monster);
      case "damage":
        return damageContent(set.damage);
      case "live":
        return set.live;
    }
  }
  return PARTS.filter(
    (part) =>
      canonical(content(before, part)) !== canonical(content(after, part)),
  );
}

export function writeSet(
  loadout: Loadout,
  set: ProfileSet,
  before = readProfileSet(loadout),
): void {
  const changed = new Set(changedParts(before, set));
  if (before) {
    const groups = (profiles: ProfileSet) => ({
      ...skillGroups(profiles.skill),
      "monster:buff": profiles.monster.monsterBuffPanels,
      damage: profiles.damage.groups,
    });
    reconcileGroups(loadout, groups(before), groups(set));
  }
  writeProfileLayout(loadout, set, before);
  if (changed.has("skill")) {
    const skillState = SETTINGS.skillMonitor.state;
    skillState.profiles = skillState.profiles.map((profile) =>
      profile.id === loadout.skillProfileId
        ? {
            ...deepCloneSettings(skillContent(set.skill)),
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
  options: NewLoadoutOptions & { retainFonts?: readonly string[] } = {},
): { loadoutId: string } | null {
  if (target.mode === "merge") {
    const loadout = findLoadout(target.loadoutId);
    if (!loadout) return null;
    addSkillDamageFonts(fonts);
    writeSet(loadout, draft);
    writeGlobals(draft.globals);
    pruneUnusedSkillDamageFonts(options.retainFonts);
    return { loadoutId: loadout.id };
  }

  // Globals first: activating the new loadout reads its composites.
  addSkillDamageFonts(fonts);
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
    ...deepCloneSettings(skillContent(set.skill)),
    id: generateProfileId("skill"),
    name: "",
  };
  SETTINGS.skillMonitor.state.profiles = [
    ...SETTINGS.skillMonitor.state.profiles,
    skillProfile,
  ];
  const id = createLoadout({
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
  writeProfileLayout(findLoadout(id)!, set);
  return id;
}
