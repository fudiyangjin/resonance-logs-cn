/**
 * @file Resolves a fantasy (resonance echo) skill id to a display icon and
 * name.
 *
 * The backend identifies every fantasy by its skill id: the live topic
 * publishes each character's equipped fantasies and recent casts that way,
 * and history timeline markers record it. A fantasy without a resonance
 * skill entry falls back to `FANTASY_PLACEHOLDER_ICON_PATH`, since showing a
 * wrong icon is worse than showing a generic one.
 */
import type { FantasyLoadoutState } from "$lib/api";
import type { EncounterTimelineEvent } from "$lib/components/encounter-timeline/timeline-data";
import fantasySkillsZhCN from "$lib/config/fantasy_skills.json";
import fantasySkillsEnUS from "$lib/config/en-US/fantasy_skills.json";
import fantasySkillsJaJP from "$lib/config/ja-JP/fantasy_skills.json";
import { getLocale, type AppLocale } from "$lib/i18n/index.svelte";
import { getLocaleFallbackChain } from "$lib/i18n/locales";
import { findResonanceSkill } from "$lib/skill-mappings";

/**
 * Fantasy names by skill id: the name of the fantasy's item without its
 * "战斗幻想·" prefix (蒂娜, not the skill 奥义！时间法令). Generated, with the
 * backend's `meter-data/FantasySkillTable.json`, by
 * `StarResonanceTool/scripts/extract_fantasy_skills.py`.
 */
const FANTASY_NAMES: Record<AppLocale, ReadonlyMap<number, string>> = {
  "zh-CN": new Map(fantasySkillsZhCN.map((row) => [row.id, row.name])),
  "en-US": new Map(fantasySkillsEnUS.map((row) => [row.id, row.name])),
  "ja-JP": new Map(fantasySkillsJaJP.map((row) => [row.id, row.name])),
};

/** Every equippable fantasy's skill id, ascending. */
export const FANTASY_SKILL_IDS: readonly number[] = fantasySkillsZhCN.map(
  (row) => row.id,
);

export function isFantasySkillId(skillId: number): boolean {
  return FANTASY_NAMES["zh-CN"].has(skillId);
}

/** Generic stand-in used whenever a fantasy has no resonance skill entry. */
export const FANTASY_PLACEHOLDER_ICON_PATH =
  "/images/resonance_skill/skill_aoyi_skill_icon_053.png";

export type FantasyIconInfo = {
  iconPath: string;
  isPlaceholder: boolean;
};

export function resolveFantasyIcon(skillId: number): FantasyIconInfo {
  const skill = findResonanceSkill(skillId);
  return skill
    ? { iconPath: skill.imagePath, isPlaceholder: false }
    : { iconPath: FANTASY_PLACEHOLDER_ICON_PATH, isPlaceholder: true };
}

export function hasFantasyName(skillId: number, locale: AppLocale): boolean {
  return Boolean(FANTASY_NAMES[locale].get(skillId)?.trim());
}

/** The fantasy's name (not its skill's), for tooltips/labels. */
export function resolveFantasyDisplayName(
  skillId: number,
  locale = getLocale(),
): string {
  for (const candidate of getLocaleFallbackChain(locale)) {
    const name = FANTASY_NAMES[candidate].get(skillId);
    if (name) return name;
  }
  return `#${skillId}`;
}

/** A fantasy as the teammate fantasy settings list it. */
export type FantasyOption = {
  skillId: number;
  /** The user's alias, else the fantasy's name. */
  label: string;
  /** Chinese name, searchable whatever the UI language. */
  zhName: string;
};

/** Every fantasy, by label. */
export function fantasyOptions(
  aliases: Readonly<Record<string, string>> | undefined,
  locale = getLocale(),
): FantasyOption[] {
  return FANTASY_SKILL_IDS.map(
    (skillId): FantasyOption => ({
      skillId,
      label:
        aliases?.[String(skillId)]?.trim() ||
        resolveFantasyDisplayName(skillId, locale),
      zhName: resolveFantasyDisplayName(skillId, "zh-CN"),
    }),
  ).sort(
    (left, right) =>
      left.label.localeCompare(right.label, "zh-Hans-CN") ||
      left.skillId - right.skillId,
  );
}

/** Options whose id, label or Chinese name contains `keyword`, at most 40. */
export function searchFantasyOptions(
  options: readonly FantasyOption[],
  keyword: string,
  excluded: (skillId: number) => boolean,
): FantasyOption[] {
  const needle = keyword.trim().toLowerCase();
  if (!needle) return [];
  return options
    .filter(
      (item) =>
        !excluded(item.skillId) &&
        (`${item.skillId}`.includes(needle) ||
          item.label.toLowerCase().includes(needle) ||
          item.zhName.toLowerCase().includes(needle)),
    )
    .slice(0, 40);
}

export type FantasyCastDisplay = {
  id: string;
  name: string;
  iconPath: string;
  remodelLevel: number | null;
};

/** `null` for a fantasy without an icon of its own. */
function fantasyCastDisplay(
  skillId: number,
  remodelLevel: number | null,
): FantasyCastDisplay | null {
  const icon = resolveFantasyIcon(skillId);
  if (icon.isPlaceholder) return null;
  return {
    id: String(skillId),
    name: resolveFantasyDisplayName(skillId),
    iconPath: icon.iconPath,
    remodelLevel,
  };
}

/** A character's equipped fantasies, in the order the backend lists them. */
export function loadoutCastDisplays(
  loadout: FantasyLoadoutState | undefined,
): FantasyCastDisplay[] {
  return (loadout?.fantasies ?? []).flatMap(
    ({ skillId, remodelLevel }) =>
      fantasyCastDisplay(skillId, remodelLevel) ?? [],
  );
}

const RECENT_FANTASY_CAST_LIMIT = 2;

type FantasyTimelineEvent = Pick<
  EncounterTimelineEvent,
  "kind" | "casterUuid" | "skillId" | "tsOffsetMs" | "remodelLevel"
>;

/** Latest two distinct fantasy types per caster, newest first. */
export function recentFantasyCastsByEntity(
  events: readonly FantasyTimelineEvent[],
): Map<string, FantasyCastDisplay[]> {
  const latestByCasterAndSkill = new Map<
    string,
    Map<number, FantasyTimelineEvent>
  >();

  for (const event of events) {
    if (event.kind !== "fantasy") continue;
    let bySkill = latestByCasterAndSkill.get(event.casterUuid);
    if (!bySkill) {
      bySkill = new Map();
      latestByCasterAndSkill.set(event.casterUuid, bySkill);
    }
    const current = bySkill.get(event.skillId);
    if (!current || event.tsOffsetMs > current.tsOffsetMs) {
      bySkill.set(event.skillId, event);
    }
  }

  const result = new Map<string, FantasyCastDisplay[]>();
  for (const [casterUuid, bySkill] of latestByCasterAndSkill) {
    const casts = [...bySkill.values()]
      .sort((left, right) => right.tsOffsetMs - left.tsOffsetMs)
      .flatMap(
        (event) => fantasyCastDisplay(event.skillId, event.remodelLevel) ?? [],
      )
      .slice(0, RECENT_FANTASY_CAST_LIMIT);
    if (casts.length > 0) result.set(casterUuid, casts);
  }
  return result;
}
