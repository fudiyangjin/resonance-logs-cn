/**
 * What history records beyond the combat facts it always keeps (app
 * settings → 历史记录), stored in `SETTINGS.historyRecording`:
 * - local casts whose start and completion are recorded ("持续技能");
 * - buffs recorded on every visible player, on top of the active skill
 *   monitor profile's coverage list and the built-in list.
 *
 * Global on purpose: kept out of `history.general` and the skill monitor
 * profiles, which travel with loadouts. Changes only affect fights recorded
 * afterwards.
 */
import presets from "$lib/config/tracked_casts.json";
import builtins from "$lib/config/history_builtin_buffs.json";
import { t, type MessageKey } from "$lib/i18n/index.svelte";
import { getClassConfigs, type ClassSkillConfig } from "$lib/skill-mappings";

export type HistoryRecordingState = {
  /** Skill ids, sorted and unique. */
  casts: number[];
  buffIds: number[];
};

/** Mirrors `MAX_HISTORY_BUFFS` in `live/bootstrap_snapshot.rs`; the
 * built-in list never counts against it. */
export const MAX_HISTORY_BUFFS = 64;
const MAX_SKILL_ID = 2_147_483_647;
const MIN_BUFF_ID = -2_147_483_648;

/** Buffs history always records (`meter-data/HistoryBuiltinBuffs.json`):
 * battle imagine buffs and the concerto tiers. */
export const HISTORY_BUILTIN_BUFFS: readonly number[] = builtins;

/** Cast ids the class cooldown skill list lacks. */
const EXTRA_CAST_SKILLS: Readonly<
  Record<string, readonly { skillId: number; nameKey: MessageKey }[]>
> = {
  // Frost Ray's channel id is not one of the frost mage's cooldown skills.
  frost_mage: [{ skillId: 1241, nameKey: "burst.frostRay" }],
};

function isPositiveId(value: unknown, max: number): value is number {
  return (
    Number.isSafeInteger(value) &&
    (value as number) > 0 &&
    (value as number) <= max
  );
}

/**
 * Normalizes whatever the store holds the way the backend does: positive
 * skill ids, unique and sorted. Development builds stored `{ skillId,
 * damageIds }` rules; their skill ids are kept. Only a missing list falls
 * back to the presets; an emptied list stays empty.
 */
export function ensureTrackedCasts(value: unknown): number[] {
  if (!Array.isArray(value)) return [...presets];
  const ids = value
    .map((entry: unknown) =>
      typeof entry === "object" && entry !== null
        ? (entry as Record<string, unknown>)["skillId"]
        : entry,
    )
    .filter((id): id is number => isPositiveId(id, MAX_SKILL_ID));
  return [...new Set(ids)].sort((a, b) => a - b);
}

/**
 * Non-zero i32 ids (negative ones name composites), unique and sorted, at
 * most {@link MAX_HISTORY_BUFFS}. A missing list is empty.
 */
export function ensureRecordedBuffIds(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const ids = value.filter(
    (id): id is number =>
      Number.isSafeInteger(id) &&
      id !== 0 &&
      id >= MIN_BUFF_ID &&
      id <= MAX_SKILL_ID,
  );
  return [...new Set(ids)].sort((a, b) => a - b).slice(0, MAX_HISTORY_BUFFS);
}

export function ensureHistoryRecording(value: unknown): HistoryRecordingState {
  const state =
    typeof value === "object" && value !== null
      ? (value as Record<string, unknown>)
      : {};
  return {
    casts: ensureTrackedCasts(state["casts"]),
    buffIds: ensureRecordedBuffIds(state["buffIds"]),
  };
}

/** Skills a class can track: cooldown skills, their derivations, extras. */
export function trackedCastSkillOptions(config: ClassSkillConfig) {
  const skills = new Map(config.skills.map((s) => [s.skillId, s.name]));
  for (const derived of config.derivations ?? [])
    skills.set(derived.derivedSkillId, derived.derivedName);
  for (const extra of EXTRA_CAST_SKILLS[config.classKey] ?? [])
    skills.set(extra.skillId, t(extra.nameKey));
  return Array.from(skills, ([skillId, name]) => ({ skillId, name }));
}

export function trackedCastNames(): Map<number, string> {
  return new Map(
    getClassConfigs().flatMap((config) =>
      trackedCastSkillOptions(config).map(
        (skill) => [skill.skillId, skill.name] as const,
      ),
    ),
  );
}
