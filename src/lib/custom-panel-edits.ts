/**
 * @file Edits of a skill-monitor profile's custom panels and user counter
 * rules. Pure `profile -> profile` functions; voice bindings and alert
 * rules that lose their subject go with the write
 * (`profile-associations.ts`).
 */
import type {
  CustomPanelContent,
  SkillProfileContent,
} from "$lib/profile-content";
import {
  canShowCounterRings,
  ensureCustomPanelContent,
} from "./custom-panel-utils";
import {
  getHudColorScheme,
  inferSkillSchemeId,
  schemePatch,
} from "./hud-color-schemes";
import { moveWhere } from "./list-ops";
import {
  createDefaultCustomPanelContent,
  type CustomPanelGroupKind,
  type InlineBuffEntry,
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

type Profile = SkillProfileContent;
export type PanelEntrySource = Pick<
  InlineBuffEntry,
  "sourceType" | "sourceId" | "counterSlotId"
>;

/** Edits work on fresh groups and entries from ensureCustomPanelContent.
 * Writing them replaces the legacy flat entry list for good. */
function withGroups(profile: Profile, groups: CustomPanelContent[]): Profile {
  return {
    ...profile,
    customPanelGroups: groups,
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
  groups: readonly CustomPanelContent[],
  source: PanelEntrySource,
): CustomPanelContent | null {
  return (
    groups.find(
      (group) =>
        group.kind === "manual" &&
        group.entries.some((entry) => sameSource(entry, source)),
    ) ?? null
  );
}

export function hasFactorPanel(groups: readonly CustomPanelContent[]): boolean {
  return groups.some((group) => group.kind === "seasonCultivateFactor");
}

/** A new panel in the color scheme the other panels follow. */
function newPanel(
  profile: Profile,
  groups: CustomPanelContent[],
  kind: CustomPanelGroupKind,
): CustomPanelContent {
  const group = createDefaultCustomPanelContent("", groups.length + 1, kind);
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
  return group;
}

export function addCustomPanelGroup(
  profile: Profile,
  kind: CustomPanelGroupKind,
): Profile {
  const groups = ensureCustomPanelContent(profile);
  if (kind === "seasonCultivateFactor" && hasFactorPanel(groups)) {
    return profile;
  }
  return withGroups(profile, [...groups, newPanel(profile, groups, kind)]);
}

export function removeCustomPanelGroup(
  profile: Profile,
  groupId: string,
): Profile {
  return withGroups(
    profile,
    ensureCustomPanelContent(profile).filter((group) => group.id !== groupId),
  );
}

/** Changes a panel's own fields; an empty name shows the default one. */
export function patchCustomPanelGroup(
  profile: Profile,
  groupId: string,
  patch: Partial<
    Pick<
      CustomPanelContent,
      "name" | "style" | "hideZeroCounters" | "appearance"
    >
  >,
): Profile {
  const groups = ensureCustomPanelContent(profile);
  const group = groups.find((item) => item.id === groupId);
  if (!group || (patch.appearance === "ring" && !canShowCounterRings(group)))
    return profile;
  Object.assign(group, patch);
  return withGroups(profile, groups);
}

function mapEntries(
  profile: Profile,
  groupId: string,
  update: (entries: InlineBuffEntry[]) => InlineBuffEntry[],
): Profile {
  const groups = ensureCustomPanelContent(profile);
  const group = groups.find((item) => item.id === groupId);
  if (group?.kind !== "manual") return profile;
  group.entries = update(group.entries);
  return withGroups(profile, groups);
}

/** Adds a row for `source` unless some panel already shows it. */
export function addCustomPanelEntry(
  profile: Profile,
  groupId: string,
  source: PanelEntrySource,
  label: string,
): Profile {
  const groups = ensureCustomPanelContent(profile);
  const group = groups.find((item) => item.id === groupId);
  if (
    group?.kind !== "manual" ||
    (group.appearance === "ring" && source.sourceType === "buff") ||
    findPanelOf(groups, source)
  )
    return profile;
  group.entries.push({
    id: `inline_${crypto.randomUUID()}`,
    sourceType: source.sourceType,
    sourceId: source.sourceId,
    ...(source.counterSlotId !== undefined
      ? { counterSlotId: source.counterSlotId }
      : {}),
    label,
    format: "timer",
  });
  return withGroups(profile, groups);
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
  to: number,
): Profile {
  return mapEntries(profile, groupId, (entries) =>
    moveWhere(entries, (entry) => entry.id === entryId, to),
  );
}

/** Move a counter to another manual panel, or split it into its own ring
 * panel when no destination is given. The source stays even when empty. */
export function moveCounterToPanel(
  profile: Profile,
  fromGroupId: string,
  entryId: string,
  toGroupId: string | null,
): Profile {
  if (fromGroupId === toGroupId) return profile;
  const groups = ensureCustomPanelContent(profile);
  const source = groups.find((group) => group.id === fromGroupId);
  const entry = source?.entries.find((item) => item.id === entryId);
  if (!source || entry?.sourceType !== "counter") return profile;

  const target =
    toGroupId === null
      ? newPanel(profile, groups, "manual")
      : groups.find((group) => group.id === toGroupId);
  if (target?.kind !== "manual") return profile;
  if (toGroupId === null) {
    target.appearance = "ring";
    target.name = entry.label;
    groups.push(target);
  }
  source.entries = source.entries.filter((item) => item !== entry);
  target.entries.push(entry);
  return withGroups(profile, groups);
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
