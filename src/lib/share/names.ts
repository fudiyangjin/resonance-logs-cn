/**
 * @file Display names of item subjects, resolved from this install's game
 * tables in the current UI language (never the author's language).
 */
import { resolveBuffDisplayName } from "$lib/config/buff-name-table";
import { lookupDbmDefaultName } from "$lib/config/dbm-table";
import {
  resolveMonsterName,
  resolveMonsterSkillName,
} from "$lib/config/game-names";
import {
  TALENT_STAGE_SPECS,
  talentStageOptions,
} from "$lib/config/talent-stages";
import { formatClassSpecLabel } from "$lib/class-labels";
import { resolvePanelAttrLabel } from "$lib/i18n/panel-attrs";
import type { BuffAliasMap } from "$lib/settings-store";
import {
  findCounterRule,
  findDutySkill,
  findResonanceSkill,
  getClassConfigs,
} from "$lib/skill-mappings";
import type { ProfileSet } from "./types";

export function buffName(
  set: ProfileSet,
  buffId: number,
  aliases: BuffAliasMap = set.globals.skillBuffAliases,
): string {
  if (buffId < 0) {
    const composite = set.globals.composites.find((item) => item.id === buffId);
    return composite?.name?.trim() || `#${buffId}`;
  }
  return resolveBuffDisplayName(buffId, aliases);
}

/** Class key of the class skill `skillId` belongs to, if any. */
export function skillClassKey(skillId: number): string | null {
  for (const config of getClassConfigs()) {
    if (config.skills.some((skill) => skill.skillId === skillId)) {
      return config.classKey;
    }
  }
  return null;
}

export function skillName(skillId: number): string {
  for (const config of getClassConfigs()) {
    const skill = config.skills.find((item) => item.skillId === skillId);
    if (skill) return skill.name;
  }
  return (
    findDutySkill(skillId)?.name ??
    findResonanceSkill(skillId)?.name ??
    `#${skillId}`
  );
}

export function className(classKey: string): string {
  return (
    getClassConfigs().find((config) => config.classKey === classKey)
      ?.className ?? classKey
  );
}

export function specLabel(cfgId: number | null): string {
  if (cfgId === null) return "";
  const specName = TALENT_STAGE_SPECS[cfgId];
  if (!specName) return "";
  const option = talentStageOptions().find((item) => item.cfgId === cfgId);
  return formatClassSpecLabel(option?.className ?? "", specName);
}

export function monsterName(monsterId: number): string {
  return resolveMonsterName(monsterId) || `#${monsterId}`;
}

export function monsterSkillName(skillId: number): string {
  return resolveMonsterSkillName(skillId) || `#${skillId}`;
}

export function dbmName(id: number, alias: string | undefined): string {
  return alias?.trim() || lookupDbmDefaultName(id) || `#${id}`;
}

export function panelAttrName(attrId: number): string {
  return resolvePanelAttrLabel({ attrId, label: `#${attrId}` });
}

export function presetCounterName(ruleId: number): string {
  return findCounterRule(ruleId)?.name ?? `#${ruleId}`;
}
