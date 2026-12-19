import type { VoiceLanguage } from "$lib/bindings";
import { hasDbmName } from "$lib/config/dbm-table";
import { hasFantasyName } from "$lib/fantasy-icons";
import { getGameData } from "$lib/i18n/game-data";
import { DEFAULT_LOCALE, type AppLocale } from "$lib/i18n/locales";
import { ensureMonsterSkillEntries } from "$lib/monster-skill-entries";
import { ensureRosterSkillEntries } from "$lib/roster-skill-entries";
import {
  hasCounterRuleTranslation,
  hasSkillTranslation,
} from "$lib/skill-mappings";
import type { VoiceBindingSubject, VoiceBindingView } from "../subject-types";
import { localeForVoiceLanguage } from "../voice-language";
import { customDbmAlias } from "./dbm";

// The normal buff catalog merges fallback rows. Index the original table
// lazily, so inspecting multiple events doesn't scan it once per event.
const namedBuffs = new Map<AppLocale, Set<number>>();

function hasBuffName(id: number, locale: AppLocale): boolean {
  let ids = namedBuffs.get(locale);
  if (!ids) {
    ids = new Set();
    for (const buff of getGameData(locale).buffNames) {
      if (buff.NameDesign?.trim()) ids.add(buff.Id);
    }
    namedBuffs.set(locale, ids);
  }
  return ids.has(id);
}

/** Only automatic game names can fall back. A player's label is intentional. */
export function usesNameFallback(
  subject: VoiceBindingSubject,
  view: VoiceBindingView,
  language: VoiceLanguage,
): boolean {
  const locale = localeForVoiceLanguage(language);
  if (locale === DEFAULT_LOCALE) return false;
  const { monster, skillProfile } = view;
  switch (subject.kind) {
    case "buff":
    case "monsterBuff":
      return (
        !view.buffAliases[String(subject.buffId)]?.trim() &&
        !hasBuffName(subject.buffId, locale)
      );
    case "skill":
      return !hasSkillTranslation(
        skillProfile?.selectedClass ?? "",
        subject.skillId,
        locale,
      );
    case "counterSlot":
      return (
        !skillProfile?.userCounterRules?.some(
          (r) => r.ruleId === subject.ruleId,
        ) && !hasCounterRuleTranslation(subject.ruleId, locale)
      );
    case "dbm":
      return (
        !hasDbmName(subject.baseSkillId, locale) &&
        !customDbmAlias(view, subject.baseSkillId)
      );
    case "teammateFantasy":
      return (
        !monster.fantasyAliases?.[String(subject.skillId)]?.trim() &&
        !hasFantasyName(subject.skillId, locale)
      );
    case "monsterSkill":
    case "rosterSkill": {
      if (
        getGameData(locale).monsterSkillNames[String(subject.skillId)]?.trim()
      )
        return false;
      const entries =
        subject.kind === "monsterSkill"
          ? ensureMonsterSkillEntries(monster.monsterSkillEntries)
          : ensureRosterSkillEntries(monster.rosterSkillEntries);
      return !entries.find((entry) => entry.skillId === subject.skillId)?.label;
    }
    case "entity":
    case "minimapCue":
    case "gameAlert":
      return false;
  }
}
