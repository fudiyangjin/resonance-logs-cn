import { lookupDefaultBuffName } from "$lib/config/buff-name-table";
import { lookupMonsterSkillDefaultName } from "$lib/config/monster-skill-search";
import { lookupDbmDefaultName } from "$lib/config/dbm-table";
import { resolveFantasyDisplayName } from "$lib/fantasy-icons";
import { APP_LOCALES, type AppLocale } from "$lib/i18n/locales";
import { findAnySkillByBaseId, getClassConfigs } from "$lib/skill-mappings";

function nameFor(kind: string, id: number, locale: AppLocale) {
  switch (kind) {
    case "buff":
    case "monsterBuff":
      return lookupDefaultBuffName(id, locale);
    case "monsterSkill":
    case "rosterSkill":
      return lookupMonsterSkillDefaultName(id, locale);
    case "dbm":
      return lookupDbmDefaultName(id, locale);
    case "skill": {
      const common = findAnySkillByBaseId("", id, locale);
      if (common) return common.name;
      for (const config of getClassConfigs(locale)) {
        const match = config.skills.find((skill) => skill.skillId === id);
        if (match) return match.name;
      }
      return;
    }
    case "teammateFantasy":
      return resolveFantasyDisplayName(id, locale);
    default:
      return;
  }
}

/** Re-read old automatic names in the requested locale. Preserve aliases. */
export function spokenGameName(
  kind: string,
  rawId: string,
  locale: AppLocale,
  label: string,
) {
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id <= 0) return label;
  const localized = nameFor(kind, id, locale)?.trim();
  if (!localized || localized === label) return label;
  return APP_LOCALES.some((lang) => nameFor(kind, id, lang)?.trim() === label)
    ? localized
    : label;
}
