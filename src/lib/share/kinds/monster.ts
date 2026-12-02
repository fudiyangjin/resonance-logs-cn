/**
 * @file Monster monitor items: target buffs, teammate buffs and cooldowns,
 * and the fantasy whitelist.
 */
import * as v from "valibot";
import {
  buffAlertRuleSchema,
  monsterBuffVoiceConfigSchema,
  positiveI32Schema,
  teammateColumnSchema,
  teammateColumnStyleSchema,
  teammateFantasyVoiceConfigSchema,
} from "$lib/loadout-import";
import type { BuffCategoryKey } from "$lib/config/buff-name-table";
import {
  ensureTeammateFantasyVoiceConfigs,
  normalizeTeammateCdSkills,
  type BuffAlertRule,
  type MonsterBuffVoiceConfig,
  type TeammateFantasyVoiceConfig,
  type TeammateBuffColumnKey,
  type TeammateBuffColumnStyle,
} from "$lib/settings-store";
import { getBuffCategoryLabel } from "$lib/config/buff-name-table";
import {
  clone,
  defineKind,
  indexOrNull,
  nullable,
  setRecord,
  uniqueKeys,
} from "../kind";
import { buffName, className } from "../names";
import { resolveFantasyDisplayName } from "$lib/fantasy-icons";
import { toFantasySkillId } from "$lib/legacy-fantasy-monster-ids";

const rankSchema = nullable(v.pipe(v.number(), v.integer(), v.minValue(0)));

// --- Target buffs -----------------------------------------------------------

type MonsterBuff = {
  /** Rank in the any-source list. */
  any: number | null;
  /** Rank in the self-applied list. */
  self: number | null;
  priority: number | null;
  alert: BuffAlertRule | null;
  voice: MonsterBuffVoiceConfig | null;
  alias: string | null;
};

export const monsterBuffKind = defineKind<MonsterBuff>({
  id: "monster.buff",
  version: 1,
  domain: "monster",
  category: "content",
  singleton: false,
  schema: v.object({
    any: rankSchema,
    self: rankSchema,
    priority: rankSchema,
    alert: nullable(buffAlertRuleSchema),
    voice: nullable(monsterBuffVoiceConfigSchema),
    alias: nullable(v.string()),
  }) as unknown as v.GenericSchema<unknown, MonsterBuff>,
  list: (set) => {
    const monster = set.monster;
    return uniqueKeys([
      ...monster.monitoredBuffIds.map(String),
      ...monster.selfAppliedBuffIds.map(String),
      ...monster.buffPriorityIds.map(String),
      ...Object.keys(monster.buffAlerts ?? {}),
      ...Object.keys(monster.monsterBuffVoiceConfigs ?? {}),
    ]);
  },
  extract: (set, key) => {
    const id = Number(key);
    const monster = set.monster;
    return {
      any: indexOrNull(monster.monitoredBuffIds, id),
      self: indexOrNull(monster.selfAppliedBuffIds, id),
      priority: indexOrNull(monster.buffPriorityIds, id),
      alert: clone(monster.buffAlerts?.[key] ?? null),
      voice: clone(monster.monsterBuffVoiceConfigs?.[key] ?? null),
      alias: set.globals.monsterBuffAliases[key] ?? null,
    };
  },
  apply: (set, key, data, ctx) => {
    const id = Number(key);
    const monster = set.monster;
    const { orders } = ctx;
    monster.monitoredBuffIds = orders.set(
      "monster.monitoredBuffIds",
      monster.monitoredBuffIds,
      id,
      data.any !== null,
      data.any,
    );
    monster.selfAppliedBuffIds = orders.set(
      "monster.selfAppliedBuffIds",
      monster.selfAppliedBuffIds,
      id,
      data.self !== null,
      data.self,
    );
    monster.buffPriorityIds = orders.set(
      "monster.buffPriorityIds",
      monster.buffPriorityIds,
      id,
      data.priority !== null,
      data.priority,
    );
    monster.buffAlerts = setRecord(monster.buffAlerts, key, data.alert);
    monster.monsterBuffVoiceConfigs = setRecord(
      monster.monsterBuffVoiceConfigs,
      key,
      data.voice,
    );
    if (data.alias && !set.globals.monsterBuffAliases[key]) {
      set.globals.monsterBuffAliases[key] = data.alias;
    }
  },
  describe: (set, key) => ({
    title: buffName(set, Number(key), set.globals.monsterBuffAliases),
  }),
});

// --- Teammate buff columns --------------------------------------------------

type TeammateBuff = {
  member: boolean;
  /** Rank in the column order. */
  column: number | null;
  style: TeammateBuffColumnStyle | null;
};

function parseColumnKey(
  key: string,
):
  | { kind: "buff"; buffId: number }
  | { kind: "category"; category: BuffCategoryKey }
  | null {
  const [kind, value] = key.split(":");
  if (kind === "buff" && value && /^\d+$/.test(value)) {
    return { kind: "buff", buffId: Number(value) };
  }
  if (kind === "category" && (value === "food" || value === "alchemy")) {
    return { kind: "category", category: value };
  }
  return null;
}

/** One column of the teammate buff matrix: a buff or a buff category. */
export const teammateBuffKind = defineKind<TeammateBuff>({
  id: "teammate.buff",
  version: 1,
  domain: "monster",
  category: "content",
  singleton: false,
  schema: v.object({
    member: v.boolean(),
    column: rankSchema,
    style: nullable(teammateColumnStyleSchema),
  }) as unknown as v.GenericSchema<unknown, TeammateBuff>,
  list: (set) => {
    const monster = set.monster;
    return uniqueKeys([
      ...(monster.teammateBuffColumnOrder ?? []),
      ...monster.teammateBuffIds.map((id) => `buff:${id}`),
      ...(monster.teammateBuffCategories ?? []).map((cat) => `category:${cat}`),
      ...Object.keys(monster.teammateBuffColumnStyles ?? {}),
    ]).filter((key) => v.is(teammateColumnSchema, key));
  },
  extract: (set, key) => {
    const parsed = parseColumnKey(key);
    const monster = set.monster;
    const member =
      parsed?.kind === "buff"
        ? monster.teammateBuffIds.includes(parsed.buffId)
        : parsed?.kind === "category"
          ? (monster.teammateBuffCategories ?? []).includes(parsed.category)
          : false;
    return {
      member,
      column: indexOrNull(
        monster.teammateBuffColumnOrder,
        key as TeammateBuffColumnKey,
      ),
      style: clone(
        monster.teammateBuffColumnStyles?.[key as TeammateBuffColumnKey] ??
          null,
      ),
    };
  },
  apply: (set, key, data, ctx) => {
    const parsed = parseColumnKey(key);
    if (!parsed) return;
    const monster = set.monster;
    const column = key as TeammateBuffColumnKey;
    if (parsed.kind === "buff") {
      monster.teammateBuffIds = ctx.orders.set(
        "monster.teammateBuffIds",
        monster.teammateBuffIds,
        parsed.buffId,
        data.member,
        null,
      );
    } else {
      monster.teammateBuffCategories = ctx.orders.set(
        "monster.teammateBuffCategories",
        monster.teammateBuffCategories,
        parsed.category,
        data.member,
        null,
      );
    }
    monster.teammateBuffColumnOrder = ctx.orders.set(
      "monster.teammateBuffColumnOrder",
      monster.teammateBuffColumnOrder,
      column,
      data.column !== null,
      data.column,
    );
    const styles = { ...(monster.teammateBuffColumnStyles ?? {}) };
    if (data.style) styles[column] = clone(data.style);
    else delete styles[column];
    monster.teammateBuffColumnStyles = styles;
  },
  describe: (set, key) => {
    const parsed = parseColumnKey(key);
    if (parsed?.kind === "category") {
      return { title: getBuffCategoryLabel(parsed.category) };
    }
    return {
      title: parsed
        ? buffName(set, parsed.buffId, set.globals.monsterBuffAliases)
        : key,
    };
  },
});

// --- Teammate cooldowns -----------------------------------------------------

type TeammateCd = { skillIds: number[] };

export const teammateCdKind = defineKind<TeammateCd>({
  id: "teammate.cd",
  version: 1,
  domain: "monster",
  category: "content",
  singleton: false,
  schema: v.object({ skillIds: v.array(positiveI32Schema) }),
  list: (set) =>
    Object.keys(normalizeTeammateCdSkills(set.monster.teammateCdSkills)),
  extract: (set, key) => ({
    skillIds: [...(set.monster.teammateCdSkills?.[key] ?? [])],
  }),
  apply: (set, key, data) => {
    set.monster.teammateCdSkills = normalizeTeammateCdSkills({
      ...set.monster.teammateCdSkills,
      [key]: [...data.skillIds],
    });
  },
  describe: (_set, key, data) => ({
    title: className(key),
    subtitle: String(data.skillIds.length),
  }),
});

// --- Fantasy whitelist ------------------------------------------------------

type Fantasy = {
  whitelisted: number | null;
  alias: string | null;
  /** The teammate-cast voice binding; absent from older packages. */
  voice: TeammateFantasyVoiceConfig | null;
};

/**
 * Keyed by fantasy skill id. The kind id predates that: packages written
 * before schema v9 key the item by the summon's monster id, which
 * `upgradeKey` converts, so they keep importing. The teammate-cast voice
 * list is separate from the whitelist, so a voiced fantasy is an item even
 * when it isn't whitelisted.
 */
export const fantasyMonsterKind = defineKind<Fantasy>({
  id: "fantasy.monster",
  version: 1,
  domain: "monster",
  category: "content",
  singleton: false,
  schema: v.object({
    whitelisted: rankSchema,
    alias: nullable(v.string()),
    voice: v.optional(nullable(teammateFantasyVoiceConfigSchema), null),
  }) as unknown as v.GenericSchema<unknown, Fantasy>,
  upgradeKey: (key) => String(toFantasySkillId(Number(key))),
  list: (set) =>
    uniqueKeys([
      ...set.monster.fantasyWhitelistSkillIds.map(String),
      ...Object.keys(set.monster.fantasyAliases ?? {}),
      ...Object.keys(
        ensureTeammateFantasyVoiceConfigs(
          set.monster.teammateFantasyVoiceConfigs,
        ),
      ),
    ]),
  extract: (set, key) => ({
    whitelisted: indexOrNull(set.monster.fantasyWhitelistSkillIds, Number(key)),
    alias: set.monster.fantasyAliases?.[key] ?? null,
    voice: clone(set.monster.teammateFantasyVoiceConfigs?.[key] ?? null),
  }),
  apply: (set, key, data, ctx) => {
    const id = Number(key);
    set.monster.fantasyWhitelistSkillIds = ctx.orders.set(
      "monster.fantasyWhitelistSkillIds",
      set.monster.fantasyWhitelistSkillIds,
      id,
      data.whitelisted !== null,
      data.whitelisted,
    );
    set.monster.fantasyAliases = setRecord(
      set.monster.fantasyAliases,
      key,
      data.alias,
    );
    set.monster.teammateFantasyVoiceConfigs = setRecord(
      set.monster.teammateFantasyVoiceConfigs,
      key,
      data.voice,
    );
  },
  describe: (_set, key, data) => ({
    title: data.alias?.trim() || resolveFantasyDisplayName(Number(key)),
  }),
});
