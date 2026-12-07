/**
 * @file Which voice bindings still have a subject to speak for.
 *
 * A binding exists exactly as long as its subject is associated in the
 * profile that holds it — the entity entry exists, a buff is shown on its
 * page (a local buff in any display area, a target buff in a monitor list),
 * the DBM entry is listed, the counter slot resolves, the minimap cue is
 * registered — and only for events that apply (an entity entry without a
 * duration has no "expiring"; a monster or roster skill binding needs its
 * watch entry, shown on its panel or not). Skill bindings form their own
 * list (a skill needs no cooldown HUD slot to be voiced), so they are
 * always associated. These pure functions are the
 * single judge: the adapters' `enumerate` / `events` (what compiles), the
 * prune functions below (what a write deletes) and the phrase GC (what
 * audio is still needed) all ask them, so the three can never disagree.
 *
 * Pruning happens inside the settings write that removes an association,
 * never from an `$effect`, and always one profile at a time: switching
 * loadouts or monster profiles prunes nothing. Pure data only (no labels,
 * no runes), so every window's startup normalization can run it.
 */
import type { MonsterBuffSourceScope } from "$lib/bindings";
import type { BuffComposite } from "$lib/buff-composites";
import { resolveBuffCategoryKey } from "$lib/config/buff-name-table";
import { ensureEntityDurationEntries } from "$lib/entity-duration-entries";
import { ensureMonsterSkillEntries } from "$lib/monster-skill-entries";
import { ensureRosterSkillEntries } from "$lib/roster-skill-entries";
import {
  ensureDbmAliases,
  GAME_ALERT_KINDS,
  parseEntityVoiceConfigKey,
  type CounterSlotVoiceConfig,
  type CounterVoiceConfigMap,
  type EntityDurationEntry,
  type EntityVoiceConfig,
  type EntityVoiceConfigMap,
  type GameAlertVoiceConfigMap,
  type MechanicVoiceConfigMap,
  type UserCounterRule,
} from "$lib/settings-store";
import {
  getResourceCountdownBuffIds,
  getResourceStackRingBuffIds,
} from "$lib/skill-mappings";
import {
  counterSlotSupportsExpiry,
  counterSlotSupportsThreshold,
  resolveCounterVoiceRules,
} from "$lib/voice-binding-counter";
import type {
  MonsterVoiceSlice,
  SkillBuffDisplaySlice,
  SkillProfileVoiceSlice,
} from "./subject-types";

export type EntityEventKind = "appeared" | "expiring" | "gone";
export type CounterEventKind = "threshold" | "expiring";

const ENTITY_EVENTS: readonly EntityEventKind[] = [
  "appeared",
  "expiring",
  "gone",
];
const ENTITY_EVENTS_WITHOUT_DURATION: readonly EntityEventKind[] = [
  "appeared",
  "gone",
];

// ---------------------------------------------------------------------------
// Association
// ---------------------------------------------------------------------------

// Pruning runs on persisted data during startup reconciliation, where a
// throw would send the whole monitoring store into recovery: list fields
// are read defensively.

/**
 * Which caster population a target-buff binding observes, derived from
 * where the buff sits in the monster monitor's lists. `null` when the buff
 * is monitored nowhere — the binding has no subject then.
 */
export function resolveMonsterBuffSourceScope(
  monitor: Pick<
    MonsterVoiceSlice,
    "monsterBuffPanels" | "selfAppliedMonitorAll"
  >,
  buffId: number,
): MonsterBuffSourceScope | null {
  for (const panel of monitor.monsterBuffPanels ?? []) {
    const entry = panel.entries.find((e) => e.buffId === buffId);
    if (entry)
      return entry.scope === "self" ? "localPlayerSource" : "anySource";
  }
  return monitor.selfAppliedMonitorAll === true ? "localPlayerSource" : null;
}

function list<T>(value: readonly T[] | null | undefined): readonly T[] {
  return Array.isArray(value) ? value : [];
}

/**
 * Whether the skill monitor page still shows `buffId` by name — the one
 * test of whether a local buff may carry an alert rule or a voice binding:
 * picked as an icon or through its category, in any buff group's list
 * (whatever the display mode or the group's "monitor all" switch), in a
 * custom panel, drawn by the class resource panel, or pinned in the
 * priority list (a pin is how a catch-all buff gets settings). Coverage
 * watches do not count.
 */
export function skillBuffKeeper(
  profile: SkillBuffDisplaySlice,
): (buffId: number) => boolean {
  const ids = new Set<number>([
    ...list(profile.monitoredBuffIds),
    ...list(profile.buffPriorityIds),
    ...getResourceCountdownBuffIds(profile.selectedClass),
  ]);
  for (const group of list(profile.buffGroups)) {
    for (const id of list(group?.buffIds)) ids.add(id);
  }
  const entries = [
    ...list(profile.customPanelGroups)
      .filter((group) => group?.kind !== "seasonCultivateFactor")
      .flatMap((group) => list(group?.entries)),
    // Not yet moved into a panel group by an older profile.
    ...list(profile.inlineBuffEntries),
  ];
  for (const entry of entries) {
    if (entry?.sourceType === "buff") ids.add(entry.sourceId);
  }
  const categories = list(profile.monitoredBuffCategories);
  return (buffId) => {
    if (ids.has(buffId)) return true;
    if (categories.length === 0) return false;
    const category = resolveBuffCategoryKey(buffId);
    return category !== undefined && categories.includes(category);
  };
}

/** The composite definitions a profile's members are resolved against
 * (global, read defensively like the profile lists). */
export type CompositeMembers = readonly Pick<
  BuffComposite,
  "id" | "memberIds"
>[];

/**
 * Whether a local buff may carry a voice binding: one the page shows by
 * name (`skillBuffKeeper`), a member of a composite it shows, whose row
 * names the member, or a buff a class resource stack ring draws. Neither
 * gets an alert rule of its own there: the composite's row lights up by the
 * composite's rule, and the ring draws no alert.
 */
export function skillBuffVoiceKeeper(
  profile: SkillBuffDisplaySlice,
  composites: CompositeMembers,
): (buffId: number) => boolean {
  const shown = skillBuffKeeper(profile);
  const voiceOnly = new Set<number>(
    getResourceStackRingBuffIds(profile.selectedClass),
  );
  for (const composite of list(composites)) {
    if (composite && shown(composite.id)) {
      for (const id of list(composite.memberIds)) voiceOnly.add(id);
    }
  }
  return (buffId) => shown(buffId) || voiceOnly.has(buffId);
}

/** Base skill ids of the DBM entries (the DBM list is the alias list). */
export function dbmEntryIds(
  slice: Pick<MonsterVoiceSlice, "dbmAliases">,
): Set<number> {
  return new Set(Object.keys(ensureDbmAliases(slice.dbmAliases)).map(Number));
}

/** Skill ids of the monster-skill watch entries. */
export function monsterSkillEntryIds(
  slice: Pick<MonsterVoiceSlice, "monsterSkillEntries">,
): Set<number> {
  return new Set(
    ensureMonsterSkillEntries(slice.monsterSkillEntries).map(
      (entry) => entry.skillId,
    ),
  );
}

/** Skill ids watched on the battle roster. */
export function rosterSkillEntryIds(
  slice: Pick<MonsterVoiceSlice, "rosterSkillEntries">,
): Set<number> {
  return new Set(
    ensureRosterSkillEntries(slice.rosterSkillEntries).map(
      (entry) => entry.skillId,
    ),
  );
}

/** Events an entity entry supports: `expiring` needs a duration. */
export function entityVoiceEvents(
  entry: Pick<EntityDurationEntry, "durationMs">,
): readonly EntityEventKind[] {
  return entry.durationMs === undefined
    ? ENTITY_EVENTS_WITHOUT_DURATION
    : ENTITY_EVENTS;
}

/**
 * The voice config of `entry`: under its canonical key, or — for settings
 * written before entity bindings were keyed by monster id — under the
 * pre-rekey key of the entry's own scope first, then of the other scope.
 */
export function entityVoiceConfigFor(
  configs: EntityVoiceConfigMap | null | undefined,
  entry: Pick<EntityDurationEntry, "monsterId" | "scope">,
): EntityVoiceConfig | undefined {
  if (!configs) return undefined;
  const candidates = Object.entries(configs).flatMap(([key, config]) => {
    const parsed = parseEntityVoiceConfigKey(key);
    return parsed?.monsterId === entry.monsterId && config
      ? [{ scope: parsed.scope, config }]
      : [];
  });
  return (
    candidates.find((candidate) => candidate.scope === undefined) ??
    candidates.find((candidate) => candidate.scope === entry.scope) ??
    candidates[0]
  )?.config;
}

/** Applicable events of every counter slot a profile can voice, per rule. */
type CounterAssociations = {
  preset: Map<number, Map<number, CounterEventKind[]>>;
  user: Map<number, Map<number, CounterEventKind[]>>;
};

function counterAssociations(
  profile: SkillProfileVoiceSlice,
): CounterAssociations {
  const associations: CounterAssociations = {
    preset: new Map(),
    user: new Map(),
  };
  // `resolveCounterVoiceRules` only reads the voice-related fields.
  const rules = resolveCounterVoiceRules(
    profile as Parameters<typeof resolveCounterVoiceRules>[0],
  );
  for (const rule of rules) {
    const slots = new Map<number, CounterEventKind[]>();
    for (const slot of rule.effectSlots) {
      const events: CounterEventKind[] = [];
      if (counterSlotSupportsThreshold(slot)) events.push("threshold");
      if (counterSlotSupportsExpiry(slot)) events.push("expiring");
      slots.set(slot.slotId, events);
    }
    associations[rule.origin].set(rule.ruleId, slots);
  }
  return associations;
}

// ---------------------------------------------------------------------------
// Pruning
// ---------------------------------------------------------------------------

/**
 * `record` with each entry mapped through `keep` (`null` drops it). Returns
 * `record` itself when nothing changed, so an unchanged write stays a no-op.
 */
function pruneRecord<C>(
  record: Record<string, C> | undefined,
  keep: (key: string, config: C) => C | null,
): Record<string, C> | undefined {
  if (!record) return record;
  let changed = false;
  const next: Record<string, C> = {};
  for (const [key, config] of Object.entries(record)) {
    const kept = config ? keep(key, config) : null;
    if (kept !== config) changed = true;
    if (kept) next[key] = kept;
  }
  return changed ? next : record;
}

/** `config` limited to `allowed` events, `null` when none is left. */
function pickEvents<C extends object>(
  config: C,
  allowed: readonly string[],
): C | null {
  const present = Object.entries(config).filter(([, value]) => value != null);
  const kept = present.filter(([event]) => allowed.includes(event));
  if (kept.length === 0) return null;
  return kept.length === present.length
    ? config
    : (Object.fromEntries(kept) as C);
}

function pruneCounterSlots(
  configs: CounterVoiceConfigMap | undefined,
  slots: Map<number, CounterEventKind[]> | undefined,
): CounterVoiceConfigMap | undefined {
  return pruneRecord(configs, (slotKey, config: CounterSlotVoiceConfig) =>
    pickEvents(config, slots?.get(Number(slotKey)) ?? []),
  );
}

/**
 * `profile` without the voice bindings whose subject it no longer
 * associates; the same object when nothing changed. Skill bindings are
 * always associated; local buff bindings go with the buff's last display
 * area (or the last shown composite it is a member of), counter bindings
 * with their slot.
 */
export function pruneSkillProfileVoice<P extends SkillProfileVoiceSlice>(
  profile: P,
  composites: CompositeMembers,
): P {
  const shown = skillBuffVoiceKeeper(profile, composites);
  const buffVoiceConfigs = pruneRecord(
    profile.buffVoiceConfigs,
    (key, config) => (shown(Number(key)) ? config : null),
  );
  const counters = counterAssociations(profile);
  const presetCounterVoiceConfigs = pruneRecord(
    profile.presetCounterVoiceConfigs,
    (ruleKey, slots) => {
      const rule = counters.preset.get(Number(ruleKey));
      const pruned = rule ? pruneCounterSlots(slots, rule) : undefined;
      return pruned && Object.keys(pruned).length > 0 ? pruned : null;
    },
  );
  let userRulesChanged = false;
  const userCounterRules = profile.userCounterRules?.map(
    (rule): UserCounterRule => {
      if (!rule.voice) return rule;
      const voice = pruneCounterSlots(
        rule.voice,
        counters.user.get(rule.ruleId),
      );
      if (voice === rule.voice) return rule;
      userRulesChanged = true;
      return { ...rule, voice: voice ?? {} };
    },
  );
  if (
    buffVoiceConfigs === profile.buffVoiceConfigs &&
    presetCounterVoiceConfigs === profile.presetCounterVoiceConfigs &&
    !userRulesChanged
  ) {
    return profile;
  }
  return {
    ...profile,
    buffVoiceConfigs,
    presetCounterVoiceConfigs,
    userCounterRules,
  };
}

/** One config per watched monster under its canonical key. */
function pruneEntityVoiceConfigs(
  configs: EntityVoiceConfigMap | undefined,
  entries: readonly Partial<EntityDurationEntry>[] | undefined,
): EntityVoiceConfigMap | undefined {
  if (!configs) return configs;
  const next: EntityVoiceConfigMap = {};
  for (const entry of ensureEntityDurationEntries(entries)) {
    const config = entityVoiceConfigFor(configs, entry);
    const kept = config ? pickEvents(config, entityVoiceEvents(entry)) : null;
    if (kept) next[String(entry.monsterId)] = kept;
  }
  const unchanged =
    Object.keys(next).length === Object.keys(configs).length &&
    Object.entries(next).every(([key, config]) => configs[key] === config);
  return unchanged ? configs : next;
}

/**
 * `monster` (the live mirror or a stored profile) without the voice
 * bindings whose subject it no longer associates; the same object when
 * nothing changed.
 */
export function pruneMonsterVoice<M extends MonsterVoiceSlice>(monster: M): M {
  const monsterBuffVoiceConfigs = pruneRecord(
    monster.monsterBuffVoiceConfigs,
    (key, config) =>
      resolveMonsterBuffSourceScope(monster, Number(key)) ? config : null,
  );
  const dbmEntries = dbmEntryIds(monster);
  const dbmVoiceConfigs = pruneRecord(monster.dbmVoiceConfigs, (key, config) =>
    dbmEntries.has(Number(key)) ? config : null,
  );
  const entityVoiceConfigs = pruneEntityVoiceConfigs(
    monster.entityVoiceConfigs,
    monster.entityDurationEntries,
  );
  const monsterSkillEntries = monsterSkillEntryIds(monster);
  const monsterSkillVoiceConfigs = pruneRecord(
    monster.monsterSkillVoiceConfigs,
    (key, config) => (monsterSkillEntries.has(Number(key)) ? config : null),
  );
  const rosterSkillEntries = rosterSkillEntryIds(monster);
  const rosterSkillVoiceConfigs = pruneRecord(
    monster.rosterSkillVoiceConfigs,
    (key, config) => (rosterSkillEntries.has(Number(key)) ? config : null),
  );
  if (
    monsterBuffVoiceConfigs === monster.monsterBuffVoiceConfigs &&
    dbmVoiceConfigs === monster.dbmVoiceConfigs &&
    entityVoiceConfigs === monster.entityVoiceConfigs &&
    monsterSkillVoiceConfigs === monster.monsterSkillVoiceConfigs &&
    rosterSkillVoiceConfigs === monster.rosterSkillVoiceConfigs
  ) {
    return monster;
  }
  return {
    ...monster,
    monsterBuffVoiceConfigs,
    dbmVoiceConfigs,
    entityVoiceConfigs,
    monsterSkillVoiceConfigs,
    rosterSkillVoiceConfigs,
  };
}

/** Minimap cue bindings of cues the scene registry still has. */
export function pruneMechanicVoiceConfigs(
  configs: MechanicVoiceConfigMap | undefined,
  knownCueIds: ReadonlySet<string>,
): MechanicVoiceConfigMap | undefined {
  return pruneRecord(configs, (cueId, config) =>
    knownCueIds.has(cueId) ? config : null,
  );
}

/** Game alert bindings of the alert kinds that exist. */
export function pruneAlertVoiceConfigs(
  configs: GameAlertVoiceConfigMap | undefined,
): GameAlertVoiceConfigMap | undefined {
  const kinds: ReadonlySet<string> = new Set(GAME_ALERT_KINDS);
  return pruneRecord(
    configs as Record<string, object> | undefined,
    (kind, c) => (kinds.has(kind) ? c : null),
  ) as GameAlertVoiceConfigMap | undefined;
}
