/**
 * @file Edits of a skill-monitor profile's custom panels and user counter
 * rules. Pure `profile -> profile` functions; voice bindings and alert
 * rules that lose their subject go with the write
 * (`profile-associations.ts`).
 */
import { ensureCustomPanelGroups } from "./custom-panel-utils";
import {
  getHudColorScheme,
  inferSkillSchemeId,
  schemePatch,
} from "./hud-color-schemes";
import { moveWhere, type MoveDirection } from "./list-ops";
import {
  createDefaultCustomPanelGroup,
  type CustomPanelGroup,
  type CustomPanelGroupKind,
  type InlineBuffEntry,
  type SkillMonitorProfile,
} from "./settings-store";
import { ensureUserCounterRules } from "./skill-mappings";
import {
  ensureBuffCoverageStyle,
  ensureTextBuffPanelStyle,
} from "./skill-monitor-normalize";
import {
  nextUserCounterRuleId,
  pruneCounterEntriesForSlots,
  withoutCounterEntries,
  type CounterRuleDefinition,
} from "./user-counter-rules";

type Profile = SkillMonitorProfile;
export type PanelEntrySource = Pick<
  InlineBuffEntry,
  "sourceType" | "sourceId" | "counterSlotId"
>;

function withGroups(
  profile: Profile,
  update: (groups: CustomPanelGroup[]) => CustomPanelGroup[],
): Profile {
  // Groups written here replace the legacy flat entry list for good.
  return {
    ...profile,
    customPanelGroups: update(ensureCustomPanelGroups(profile)),
    inlineBuffEntries: [],
  };
}

function sameSource(entry: InlineBuffEntry, source: PanelEntrySource) {
  return (
    entry.sourceType === source.sourceType &&
    entry.sourceId === source.sourceId &&
    (source.sourceType !== "counter" ||
      entry.counterSlotId === source.counterSlotId)
  );
}

/** The panel already showing `source`: a buff or counter slot sits in at
 * most one panel. */
export function findPanelOf(
  groups: readonly CustomPanelGroup[],
  source: PanelEntrySource,
): CustomPanelGroup | null {
  return (
    groups.find(
      (group) =>
        group.kind === "manual" &&
        group.entries.some((entry) => sameSource(entry, source)),
    ) ?? null
  );
}

export function hasFactorPanel(groups: readonly CustomPanelGroup[]): boolean {
  return groups.some((group) => group.kind === "seasonCultivateFactor");
}

/** A new panel, in the color scheme the other panels follow. The season
 * panel exists at most once. */
export function addCustomPanelGroup(
  profile: Profile,
  kind: CustomPanelGroupKind,
): Profile {
  const groups = ensureCustomPanelGroups(profile);
  if (kind === "seasonCultivateFactor" && hasFactorPanel(groups)) {
    return profile;
  }
  const group = createDefaultCustomPanelGroup("", groups.length + 1, kind);
  const scheme = getHudColorScheme(
    inferSkillSchemeId({
      textBuffPanelStyle: ensureTextBuffPanelStyle(profile),
      buffCoverageStyle: ensureBuffCoverageStyle(profile),
      customPanelGroups: groups,
    }),
  );
  group.style = {
    ...group.style,
    ...schemePatch(scheme, "customGroup", groups.length),
  };
  return withGroups(profile, (current) => [...current, group]);
}

export function removeCustomPanelGroup(
  profile: Profile,
  groupId: string,
): Profile {
  return withGroups(profile, (groups) =>
    groups.filter((group) => group.id !== groupId),
  );
}

/** Changes a panel's own fields; an empty name shows the default one. */
export function patchCustomPanelGroup(
  profile: Profile,
  groupId: string,
  patch: Partial<Pick<CustomPanelGroup, "name" | "style" | "hideZeroCounters">>,
): Profile {
  return withGroups(profile, (groups) =>
    groups.map((group) =>
      group.id === groupId ? { ...group, ...patch } : group,
    ),
  );
}

function mapEntries(
  profile: Profile,
  groupId: string,
  update: (entries: InlineBuffEntry[]) => InlineBuffEntry[],
): Profile {
  return withGroups(profile, (groups) =>
    groups.map((group) =>
      group.id === groupId && group.kind === "manual"
        ? { ...group, entries: update(group.entries) }
        : group,
    ),
  );
}

/** Adds a row for `source` unless some panel already shows it. */
export function addCustomPanelEntry(
  profile: Profile,
  groupId: string,
  source: PanelEntrySource,
  label: string,
): Profile {
  if (findPanelOf(ensureCustomPanelGroups(profile), source)) return profile;
  const entry: InlineBuffEntry = {
    id: `inline_${crypto.randomUUID()}`,
    sourceType: source.sourceType,
    sourceId: source.sourceId,
    ...(source.counterSlotId !== undefined
      ? { counterSlotId: source.counterSlotId }
      : {}),
    label,
    format: "timer",
  };
  return mapEntries(profile, groupId, (entries) => [...entries, entry]);
}

export function removeCustomPanelEntry(
  profile: Profile,
  groupId: string,
  entryId: string,
): Profile {
  return mapEntries(profile, groupId, (entries) =>
    entries.filter((entry) => entry.id !== entryId),
  );
}

export function patchCustomPanelEntry(
  profile: Profile,
  groupId: string,
  entryId: string,
  patch: Partial<Pick<InlineBuffEntry, "label" | "hideWhenZero" | "format">>,
): Profile {
  return mapEntries(profile, groupId, (entries) =>
    entries.map((entry) =>
      entry.id === entryId ? { ...entry, ...patch } : entry,
    ),
  );
}

export function moveCustomPanelEntry(
  profile: Profile,
  groupId: string,
  entryId: string,
  direction: MoveDirection,
): Profile {
  return mapEntries(profile, groupId, (entries) =>
    moveWhere(entries, (entry) => entry.id === entryId, direction),
  );
}

/**
 * Creates (`ruleId === null`) or replaces a user counter rule. Editing
 * keeps the rule's voice bindings as stored now and drops the panel rows of
 * slots the edit removed.
 */
export function saveUserCounterRule(
  profile: Profile,
  body: { name: string } & CounterRuleDefinition,
  ruleId: number | null,
  presetRules: readonly { ruleId: number }[],
): Profile {
  const rules = ensureUserCounterRules(profile.userCounterRules);
  if (ruleId === null) {
    return {
      ...profile,
      userCounterRules: [
        ...rules,
        { ruleId: nextUserCounterRuleId(rules, presetRules), ...body },
      ],
    };
  }
  return pruneCounterEntriesForSlots(
    {
      ...profile,
      userCounterRules: rules.map((rule) =>
        rule.ruleId === ruleId ? { ...rule, ...body } : rule,
      ),
    },
    ruleId,
    new Set(body.effectSlots.map((slot) => slot.slotId)),
  );
}

/** Drops a user counter rule and every panel row showing it. */
export function removeUserCounterRule(
  profile: Profile,
  ruleId: number,
): Profile {
  return withoutCounterEntries(
    {
      ...profile,
      userCounterRules: ensureUserCounterRules(profile.userCounterRules).filter(
        (rule) => rule.ruleId !== ruleId,
      ),
    },
    (entry) => entry.sourceId === ruleId,
  );
}
