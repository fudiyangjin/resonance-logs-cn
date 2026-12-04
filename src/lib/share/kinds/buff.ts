/**
 * @file Skill monitor buff items: monitored buffs, their groups, composite
 * buffs, coverage watches and custom panels.
 */
import * as v from "valibot";
import {
  buffAlertRuleSchema,
  buffGroupSchema,
  buffVoiceConfigSchema,
  customPanelGroupSchema,
  finiteNumberSchema,
  pointSchema,
} from "$lib/loadout-import";
import { DEFAULT_ICON_SIZE } from "$lib/hud-layout/transform";
import {
  transformBuffGroup,
  transformCustomPanelGroup,
} from "$lib/hud-layout/walk";
import { defaultBuffGroupPosition } from "$lib/skill-monitor-normalize";
import {
  ensureBuffComposites,
  isBuffCompositeId,
  MAX_BUFF_COMPOSITES,
  type BuffComposite,
} from "$lib/buff-composites";
import {
  MAX_BUFF_COVERAGE_ENTRIES,
  type BuffAlertRule,
  type BuffGroup,
  type BuffVoiceConfig,
  type CustomPanelGroup,
} from "$lib/settings-store";
import {
  clone,
  defineKind,
  indexOrNull,
  nullable,
  setRecord,
  uniqueKeys,
} from "../kind";
import { buffName } from "../names";
import type { ItemRef } from "../types";

const rankSchema = nullable(v.pipe(v.number(), v.integer(), v.minValue(0)));

function compositeDep(buffId: number): ItemRef[] {
  return buffId < 0 ? [{ kind: "buff.composite", key: String(buffId) }] : [];
}

// --- Monitored buffs --------------------------------------------------------

type GroupMembership = {
  id: string;
  index: number;
  /** A group's own priority rank: only bundles from before the profile's
   * single priority list carry it (it folds into that list on import). */
  priority?: number | null;
};

/** Where a folded group priority ranks: after every profile pick of the
 * same bundle, as the HUD sorted group priorities after the profile's. */
const FOLDED_GROUP_PRIORITY_RANK = 1_000_000;

type BuffMonitor = {
  /** Rank in `monitoredBuffIds`, `null` when not a member. */
  monitored: number | null;
  priority: number | null;
  groups: GroupMembership[];
  alert: BuffAlertRule | null;
  voice: BuffVoiceConfig | null;
  alias: string | null;
  icon: { position: { x: number; y: number } | null; size: number | null };
};

export const buffMonitorKind = defineKind<BuffMonitor>({
  id: "buff.monitor",
  version: 1,
  domain: "skill",
  category: "content",
  singleton: false,
  placement: ["icon"],
  // A placed icon scales with its position, from the default size if unset
  // (as `transformIconSizes` does locally).
  relayout: (data, t) => {
    const { position, size } = data.icon;
    return {
      ...data,
      icon: {
        position: position ? t.point(position) : null,
        size:
          t.resizes && (position || size !== null)
            ? t.icon(size ?? DEFAULT_ICON_SIZE)
            : size,
      },
    };
  },
  schema: v.object({
    monitored: rankSchema,
    priority: rankSchema,
    groups: v.optional(
      v.array(
        v.object({
          id: v.string(),
          index: v.pipe(v.number(), v.integer(), v.minValue(0)),
          priority: rankSchema,
        }),
      ),
      [],
    ),
    alert: nullable(buffAlertRuleSchema),
    voice: nullable(buffVoiceConfigSchema),
    alias: nullable(v.string()),
    icon: v.optional(
      v.object({
        position: nullable(pointSchema),
        size: nullable(finiteNumberSchema),
      }),
      { position: null, size: null },
    ),
  }) as unknown as v.GenericSchema<unknown, BuffMonitor>,
  list: (set) => {
    const skill = set.skill;
    return uniqueKeys([
      ...skill.monitoredBuffIds.map(String),
      ...skill.buffPriorityIds.map(String),
      ...(skill.buffGroups ?? []).flatMap((group) => group.buffIds.map(String)),
      ...Object.keys(skill.buffAlerts ?? {}),
      ...Object.keys(skill.buffVoiceConfigs ?? {}),
    ]);
  },
  extract: (set, key) => {
    const id = Number(key);
    const skill = set.skill;
    const groups: GroupMembership[] = [];
    for (const group of skill.buffGroups ?? []) {
      const index = group.buffIds.indexOf(id);
      if (index === -1) continue;
      groups.push({ id: group.id, index });
    }
    return {
      monitored: indexOrNull(skill.monitoredBuffIds, id),
      priority: indexOrNull(skill.buffPriorityIds, id),
      groups,
      alert: clone(skill.buffAlerts?.[key] ?? null),
      voice: clone(skill.buffVoiceConfigs?.[key] ?? null),
      alias: id > 0 ? (set.globals.buffAliases[key] ?? null) : null,
      icon: {
        position: clone(skill.overlayPositions.iconBuffPositions?.[id] ?? null),
        size: skill.overlaySizes.iconBuffSizes?.[id] ?? null,
      },
    };
  },
  apply: (set, key, data, ctx) => {
    const id = Number(key);
    const skill = set.skill;
    const { orders } = ctx;
    skill.monitoredBuffIds = orders.set(
      "skill.monitoredBuffIds",
      skill.monitoredBuffIds,
      id,
      data.monitored !== null,
      data.monitored,
    );
    const groupPriority =
      data.groups.find((membership) => membership.priority != null)?.priority ??
      null;
    const priority =
      data.priority ??
      (groupPriority === null
        ? null
        : FOLDED_GROUP_PRIORITY_RANK + groupPriority);
    skill.buffPriorityIds = orders.set(
      "skill.buffPriorityIds",
      skill.buffPriorityIds,
      id,
      priority !== null,
      priority,
    );
    const groups = skill.buffGroups ?? [];
    const knownGroup = data.groups.some((membership) =>
      groups.some((group) => group.id === membership.id),
    );
    // Its groups did not come along: the first group takes it.
    const fallback =
      !knownGroup && data.groups.length > 0 ? groups[0]?.id : undefined;
    for (const group of groups) {
      const membership =
        data.groups.find((item) => item.id === group.id) ??
        (group.id === fallback
          ? { id: group.id, index: Number.MAX_SAFE_INTEGER }
          : undefined);
      group.buffIds = orders.set(
        `skill.buffGroups.${group.id}.buffIds`,
        group.buffIds,
        id,
        membership !== undefined,
        membership?.index ?? null,
      );
    }
    skill.buffAlerts = setRecord(skill.buffAlerts, key, data.alert);
    skill.buffVoiceConfigs = setRecord(skill.buffVoiceConfigs, key, data.voice);
    // The player's own alias wins; aliases are shared by every loadout.
    if (id > 0 && data.alias && !set.globals.buffAliases[key]) {
      set.globals.buffAliases[key] = data.alias;
    }
    const positions = (skill.overlayPositions.iconBuffPositions ??= {});
    if (data.icon.position && !positions[id]) {
      positions[id] = clone(data.icon.position);
    }
    const sizes = (skill.overlaySizes.iconBuffSizes ??= {});
    if (data.icon.size !== null && sizes[id] === undefined) {
      sizes[id] = data.icon.size;
    }
  },
  deps: (set, key) => [
    ...compositeDep(Number(key)),
    ...(set.skill.buffGroups ?? [])
      .filter((group) => group.buffIds.includes(Number(key)))
      .map((group) => ({ kind: "buff.group" as const, key: group.id })),
  ],
  describe: (set, key) => ({ title: buffName(set, Number(key)) }),
});

// --- Buff groups ------------------------------------------------------------

type BuffGroupData = Omit<BuffGroup, "id" | "buffIds"> & {
  index: number | null;
};

/** A grouped-mode icon grid: a container buffs sit in. */
export const buffGroupKind = defineKind<BuffGroupData>({
  id: "buff.group",
  version: 1,
  domain: "skill",
  category: "appearance",
  singleton: false,
  placement: ["index", "position", "iconSize"],
  relayout: (data, t) =>
    transformBuffGroup(data, defaultBuffGroupPosition(data.index ?? 0), t),
  schema: v.object({
    ...v.omit(buffGroupSchema, ["id", "buffIds", "priorityBuffIds"]).entries,
    index: rankSchema,
  }),
  list: (set) => (set.skill.buffGroups ?? []).map((group) => group.id),
  extract: (set, key) => {
    const groups = set.skill.buffGroups ?? [];
    const index = groups.findIndex((group) => group.id === key);
    const { id: _id, buffIds: _buffIds, ...group } = clone(groups[index]!);
    void _id;
    void _buffIds;
    return { ...group, index };
  },
  apply: (set, key, data, ctx) => {
    const { index, ...props } = clone(data);
    const groups = set.skill.buffGroups ?? [];
    const existing = groups.find((group) => group.id === key);
    if (existing) {
      Object.assign(existing, props);
      return;
    }
    set.skill.buffGroups = ctx.orders.placeBy(
      "skill.buffGroups",
      groups,
      { ...props, id: key, buffIds: [] },
      (group) => group.id,
      index,
    );
  },
  describe: (_set, key, data) => ({ title: data.name.trim() || key }),
});

// --- Composite buffs --------------------------------------------------------

type CompositeData = Omit<BuffComposite, "id"> & {
  /** The player's names for the members: the rows of a member-showing
   * composite read them. Optional, so older versions import the rest. */
  memberAliases?: Record<string, string>;
};

/** The names `aliases` gives `memberIds`; `undefined` when none has one. */
function memberAliasesOf(
  memberIds: readonly number[],
  aliases: Readonly<Record<string, string>>,
): Record<string, string> | undefined {
  const picked: Record<string, string> = {};
  for (const memberId of memberIds) {
    const alias = aliases[String(memberId)];
    if (alias) picked[String(memberId)] = alias;
  }
  return Object.keys(picked).length > 0 ? picked : undefined;
}

/** A composite buff (global, shared by every loadout), with its members'
 * names. Ids are remapped on import when they collide (`share/apply.ts`). */
export const buffCompositeKind = defineKind<CompositeData>({
  id: "buff.composite",
  version: 1,
  domain: "skill",
  category: "content",
  singleton: false,
  schema: v.pipe(
    v.looseObject({
      name: v.string(),
      memberIds: v.array(v.number()),
      memberAliases: v.optional(v.record(v.string(), v.string())),
    }),
    v.check(
      (value) => ensureBuffComposites([{ ...value, id: -1 }]).length === 1,
      "invalid composite buff",
    ),
    v.transform((value): CompositeData => {
      const { id: _id, ...composite } = ensureBuffComposites([
        { ...value, id: -1 },
      ])[0]!;
      void _id;
      const memberAliases = memberAliasesOf(
        composite.memberIds,
        value.memberAliases ?? {},
      );
      return memberAliases ? { ...composite, memberAliases } : composite;
    }),
  ),
  list: (set) =>
    set.globals.composites.map((composite) => String(composite.id)),
  extract: (set, key) => {
    const { id: _id, ...composite } = clone(
      set.globals.composites.find((item) => String(item.id) === key)!,
    );
    void _id;
    const memberAliases = memberAliasesOf(
      composite.memberIds,
      set.globals.buffAliases,
    );
    return memberAliases ? { ...composite, memberAliases } : composite;
  },
  apply: (set, key, data) => {
    const id = Number(key);
    if (!isBuffCompositeId(id)) return;
    const { memberAliases, ...definition } = data;
    const composites = set.globals.composites;
    const next: BuffComposite = { ...clone(definition), id };
    const index = composites.findIndex((item) => item.id === id);
    if (index !== -1) composites[index] = next;
    else if (composites.length < MAX_BUFF_COMPOSITES) composites.push(next);
    else return;
    // The player's own names win, as for a single buff's.
    for (const [memberId, alias] of Object.entries(memberAliases ?? {})) {
      if (!set.globals.buffAliases[memberId]) {
        set.globals.buffAliases[memberId] = alias;
      }
    }
  },
  describe: (_set, key, data) => ({ title: data.name.trim() || `#${key}` }),
});

// --- Coverage watches -------------------------------------------------------

type CoverageData = {
  id: string;
  label: string;
  showInLive: boolean;
  index: number | null;
};

export const buffCoverageKind = defineKind<CoverageData>({
  id: "buff.coverage",
  version: 1,
  domain: "skill",
  category: "content",
  singleton: false,
  placement: ["index"],
  schema: v.object({
    id: v.string(),
    label: v.string(),
    showInLive: v.optional(v.boolean(), true),
    index: rankSchema,
  }),
  list: (set) =>
    (set.skill.buffCoverageEntries ?? []).map((entry) => String(entry.buffId)),
  extract: (set, key) => {
    const entries = set.skill.buffCoverageEntries ?? [];
    const index = entries.findIndex((entry) => String(entry.buffId) === key);
    const entry = entries[index]!;
    return {
      id: entry.id,
      label: entry.label,
      showInLive: entry.showInLive,
      index,
    };
  },
  apply: (set, key, data, ctx) => {
    const buffId = Number(key);
    const entries = set.skill.buffCoverageEntries ?? [];
    const existing = entries.find((entry) => entry.buffId === buffId);
    if (existing) {
      existing.label = data.label;
      existing.showInLive = data.showInLive;
      return;
    }
    if (entries.length >= MAX_BUFF_COVERAGE_ENTRIES) return;
    const id = entries.some((entry) => entry.id === data.id)
      ? `coverage_${crypto.randomUUID()}`
      : data.id;
    set.skill.buffCoverageEntries = ctx.orders.placeBy(
      "skill.buffCoverageEntries",
      entries,
      { id, buffId, label: data.label, showInLive: data.showInLive },
      (entry) => String(entry.buffId),
      data.index,
    );
  },
  deps: (_set, key) => compositeDep(Number(key)),
  describe: (set, key, data) => ({
    title: data.label.trim() || buffName(set, Number(key)),
  }),
});

// --- Custom panels ----------------------------------------------------------

type CustomPanelData = Omit<CustomPanelGroup, "id"> & { index: number | null };

export const customPanelKind = defineKind<CustomPanelData>({
  id: "panel.custom",
  version: 1,
  domain: "skill",
  category: "content",
  singleton: false,
  placement: ["index", "position", "scale"],
  relayout: (data, t) => transformCustomPanelGroup(data, t),
  schema: v.object({
    ...v.omit(customPanelGroupSchema, ["id"]).entries,
    index: rankSchema,
  }) as unknown as v.GenericSchema<unknown, CustomPanelData>,
  list: (set) => (set.skill.customPanelGroups ?? []).map((group) => group.id),
  extract: (set, key) => {
    const groups = set.skill.customPanelGroups ?? [];
    const index = groups.findIndex((group) => group.id === key);
    const { id: _id, ...group } = clone(groups[index]!);
    void _id;
    return { ...group, index };
  },
  apply: (set, key, data, ctx) => {
    const { index, ...group } = clone(data);
    set.skill.customPanelGroups = ctx.orders.placeBy(
      "skill.customPanelGroups",
      set.skill.customPanelGroups ?? [],
      { ...group, id: key },
      (item) => item.id,
      index,
    );
  },
  deps: (set, key) => {
    const group = (set.skill.customPanelGroups ?? []).find(
      (item) => item.id === key,
    );
    const userRules = new Set(
      (set.skill.userCounterRules ?? []).map((rule) => rule.ruleId),
    );
    return (group?.entries ?? []).flatMap((entry): ItemRef[] => {
      if (entry.sourceType === "buff") return compositeDep(entry.sourceId);
      return userRules.has(entry.sourceId)
        ? [{ kind: "counter.user", key: String(entry.sourceId) }]
        : [];
    });
  },
  describe: (_set, key, data) => ({ title: data.name.trim() || key }),
});
