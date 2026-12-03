/**
 * @file Dungeon mechanic items: boss DBM timers, entity durations, monster
 * skill watches and battle-roster skills.
 */
import * as v from "valibot";
import {
  dbmVoiceConfigSchema,
  entityDurationEntrySchema,
  entityVoiceConfigSchema,
  monsterSkillVoiceConfigMapSchema,
  rosterSkillVoiceConfigMapSchema,
} from "$lib/loadout-import";
import { ensureEntityDurationEntries } from "$lib/entity-duration-entries";
import { ensureMonsterSkillEntries } from "$lib/monster-skill-entries";
import { ensureRosterSkillEntries } from "$lib/roster-skill-entries";
import {
  ensureDbmAliases,
  type DbmVoiceConfig,
  type EntityDurationEntry,
  type EntityVoiceConfig,
  type MonsterSkillVoiceConfig,
  type MonsterSkillWatchEntry,
  type RosterSkillEntry,
  type RosterSkillVoiceConfig,
} from "$lib/settings-store";
import { entityVoiceConfigFor } from "$lib/voice/association";
import { clone, defineKind, nullable, setRecord } from "../kind";
import { dbmName, monsterName, monsterSkillName } from "../names";

const rankSchema = nullable(v.pipe(v.number(), v.integer(), v.minValue(0)));

// --- Boss DBM timers ----------------------------------------------------------

type Dbm = { alias: string; voice: DbmVoiceConfig | null };

/** A DBM entry: the alias list is the entry list (`voice/association.ts`). */
export const dbmSkillKind = defineKind<Dbm>({
  id: "dbm.skill",
  version: 1,
  domain: "monster",
  category: "content",
  singleton: false,
  schema: v.object({
    alias: v.pipe(v.string(), v.trim(), v.minLength(1)),
    voice: nullable(dbmVoiceConfigSchema),
  }) as unknown as v.GenericSchema<unknown, Dbm>,
  list: (set) => Object.keys(ensureDbmAliases(set.monster.dbmAliases)),
  extract: (set, key) => ({
    alias: set.monster.dbmAliases[key] ?? "",
    voice: clone(set.monster.dbmVoiceConfigs?.[key] ?? null),
  }),
  apply: (set, key, data) => {
    set.monster.dbmAliases = { ...set.monster.dbmAliases, [key]: data.alias };
    set.monster.dbmVoiceConfigs = setRecord(
      set.monster.dbmVoiceConfigs,
      key,
      data.voice,
    );
  },
  describe: (_set, key, data) => ({ title: dbmName(Number(key), data.alias) }),
});

// --- Entity durations -------------------------------------------------------

type EntityData = {
  entry: Omit<EntityDurationEntry, "monsterId" | "scope">;
  index: number | null;
  /** Bindings of the monster; entries of both scopes share them. */
  voice: EntityVoiceConfig | null;
};

function entityKey(
  entry: Pick<EntityDurationEntry, "monsterId" | "scope">,
): string {
  return `${entry.monsterId}:${entry.scope}`;
}

function parseEntityKey(
  key: string,
): { monsterId: number; scope: "self" | "any" } | null {
  const match = /^(\d+):(self|any)$/.exec(key);
  return match
    ? { monsterId: Number(match[1]), scope: match[2] as "self" | "any" }
    : null;
}

export const entityDurationKind = defineKind<EntityData>({
  id: "entity.duration",
  version: 1,
  domain: "monster",
  category: "content",
  singleton: false,
  placement: ["index"],
  schema: v.object({
    entry: v.omit(entityDurationEntrySchema, ["monsterId", "scope"]),
    index: rankSchema,
    voice: nullable(entityVoiceConfigSchema),
  }) as unknown as v.GenericSchema<unknown, EntityData>,
  list: (set) =>
    ensureEntityDurationEntries(set.monster.entityDurationEntries).map(
      entityKey,
    ),
  extract: (set, key) => {
    const entries = ensureEntityDurationEntries(
      set.monster.entityDurationEntries,
    );
    const index = entries.findIndex((entry) => entityKey(entry) === key);
    const {
      monsterId: _monsterId,
      scope: _scope,
      ...entry
    } = clone(entries[index]!);
    void _monsterId;
    void _scope;
    return {
      entry,
      index,
      voice: clone(
        entityVoiceConfigFor(set.monster.entityVoiceConfigs, entries[index]!) ??
          null,
      ),
    };
  },
  apply: (set, key, data, ctx) => {
    const parsed = parseEntityKey(key);
    if (!parsed) return;
    const entries = ensureEntityDurationEntries(
      set.monster.entityDurationEntries,
    );
    const entry: EntityDurationEntry = {
      ...clone(data.entry),
      ...parsed,
      id: entries.some(
        (item) => item.id === data.entry.id && entityKey(item) !== key,
      )
        ? `entity_${crypto.randomUUID()}`
        : data.entry.id,
    };
    set.monster.entityDurationEntries = ctx.orders.placeBy(
      "monster.entityDurationEntries",
      entries,
      entry,
      entityKey,
      data.index,
    );
    set.monster.entityVoiceConfigs = setRecord(
      set.monster.entityVoiceConfigs,
      String(parsed.monsterId),
      data.voice,
    );
  },
  describe: (_set, key, data) => {
    const parsed = parseEntityKey(key);
    return {
      title: data.entry.label.trim() || monsterName(parsed?.monsterId ?? 0),
      ...(parsed ? { subtitle: parsed.scope } : {}),
    };
  },
});

// --- Monster skill watches --------------------------------------------------

type MonsterSkillData = {
  entry: Omit<MonsterSkillWatchEntry, "skillId">;
  index: number | null;
  voice: MonsterSkillVoiceConfig | null;
};

export const monsterSkillKind = defineKind<MonsterSkillData>({
  id: "monster.skill",
  version: 1,
  domain: "monster",
  category: "content",
  singleton: false,
  placement: ["index"],
  schema: v.object({
    entry: v.object({
      label: v.optional(v.string(), ""),
      displayMs: v.number(),
      countdown: v.optional(v.boolean()),
      hidden: v.optional(v.boolean()),
    }),
    index: rankSchema,
    voice: nullable(monsterSkillVoiceConfigMapSchema.value),
  }) as unknown as v.GenericSchema<unknown, MonsterSkillData>,
  list: (set) =>
    ensureMonsterSkillEntries(set.monster.monsterSkillEntries).map((entry) =>
      String(entry.skillId),
    ),
  extract: (set, key) => {
    const entries = ensureMonsterSkillEntries(set.monster.monsterSkillEntries);
    const index = entries.findIndex((entry) => String(entry.skillId) === key);
    const { skillId: _skillId, ...entry } = clone(entries[index]!);
    void _skillId;
    return {
      entry,
      index,
      voice: clone(set.monster.monsterSkillVoiceConfigs?.[key] ?? null),
    };
  },
  apply: (set, key, data, ctx) => {
    set.monster.monsterSkillEntries = ctx.orders.placeBy(
      "monster.monsterSkillEntries",
      ensureMonsterSkillEntries(set.monster.monsterSkillEntries),
      { ...clone(data.entry), skillId: Number(key) },
      (entry) => String(entry.skillId),
      data.index,
    );
    set.monster.monsterSkillVoiceConfigs = setRecord(
      set.monster.monsterSkillVoiceConfigs,
      key,
      data.voice,
    );
  },
  describe: (_set, key, data) => ({
    title: data.entry.label.trim() || monsterSkillName(Number(key)),
  }),
});

// --- Battle roster skills ---------------------------------------------------

type RosterSkillData = {
  entry: Omit<RosterSkillEntry, "skillId">;
  index: number | null;
  voice: RosterSkillVoiceConfig | null;
};

export const rosterSkillKind = defineKind<RosterSkillData>({
  id: "roster.skill",
  version: 1,
  domain: "monster",
  category: "content",
  singleton: false,
  placement: ["index"],
  schema: v.object({
    entry: v.object({
      label: v.optional(v.string(), ""),
      cooldownSeconds: v.optional(v.number()),
    }),
    index: rankSchema,
    voice: nullable(rosterSkillVoiceConfigMapSchema.value),
  }) as unknown as v.GenericSchema<unknown, RosterSkillData>,
  list: (set) =>
    ensureRosterSkillEntries(set.monster.rosterSkillEntries).map((entry) =>
      String(entry.skillId),
    ),
  extract: (set, key) => {
    const entries = ensureRosterSkillEntries(set.monster.rosterSkillEntries);
    const index = entries.findIndex((entry) => String(entry.skillId) === key);
    const { skillId: _skillId, ...entry } = clone(entries[index]!);
    void _skillId;
    return {
      entry,
      index,
      voice: clone(set.monster.rosterSkillVoiceConfigs?.[key] ?? null),
    };
  },
  apply: (set, key, data, ctx) => {
    set.monster.rosterSkillEntries = ctx.orders.placeBy(
      "monster.rosterSkillEntries",
      ensureRosterSkillEntries(set.monster.rosterSkillEntries),
      { ...clone(data.entry), skillId: Number(key) },
      (entry) => String(entry.skillId),
      data.index,
    );
    set.monster.rosterSkillVoiceConfigs = setRecord(
      set.monster.rosterSkillVoiceConfigs,
      key,
      data.voice,
    );
  },
  describe: (_set, key, data) => ({
    title: data.entry.label.trim() || monsterSkillName(Number(key)),
  }),
});
