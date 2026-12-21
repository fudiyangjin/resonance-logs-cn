import type {
  SkillProfileContent,
  BuffGroupContent,
  AttributeStyle,
} from "./profile-content";
import { ensureCustomPanelGroups } from "./custom-panel-utils";
import {
  AVAILABLE_PANEL_ATTRS,
  type BuffCoverageEntry,
  type BuffCoverageStyle,
  type BuffGroup,
  type CustomPanelGroupKind,
  type CustomPanelStyle,
  type OverlaySizes,
  type PanelAreaRowRef,
  type PanelAttrConfig,
  type ResourceTextStyle,
  type RosterPanelStyle,
  type ShieldDetailStyle,
  type SkillMonitorProfile,
  type TextBuffPanelStyle,
  createDefaultBuffCoverageStyle,
  createDefaultCustomPanelStyle,
  createDefaultPanelTextStyle,
  createDefaultSkillMonitorProfile,
  MAX_BUFF_COVERAGE_ENTRIES,
  ensureOverlayTextStyle,
  ensurePanelTextStyle,
} from "$lib/settings-store";
import { unique } from "$lib/list-ops";
import { dropLegacyUserCounterRules } from "$lib/user-counter-rules";
import { DEFAULT_ROSTER_PANEL_WIDTH } from "$lib/monster-roster-settings";
import { normalizeSkillCdRegions } from "$lib/skill-cd-layout";
import {
  ensureRowStyleRef,
  ensureTextRowLayout,
  ensureTextRowTrack,
} from "$lib/hud-text-row";

export const DEFAULT_OVERLAY_SIZES: OverlaySizes = {
  skillCdGroupScale: 1,
  resourceGroupScale: 1,
  textBuffPanelScale: 1,
  panelAttrGroupScale: 1,
  customPanelGroupScale: 1,
  shieldDetailGroupScale: 1,
  buffCoverageGroupScale: 1,
  panelAttrGap: 4,
  panelAttrFontSize: 14,
  panelAttrColumnGap: 12,
  panelAttrTextStyle: createDefaultPanelTextStyle(),
  iconBuffSizes: {},
  categoryIconSizes: {},
};

export function clampRounded(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function clampDecimal(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Where the n-th buff group sits until it is moved; groups step diagonally. */
export function defaultBuffGroupPosition(index: number): BuffGroup["position"] {
  return { x: 40 + index * 40, y: 310 + index * 40 };
}

export function buffGroupContent(
  group: BuffGroupContent,
  index: number,
): BuffGroupContent {
  return {
    id: group.id ?? `group_${index + 1}`,
    name: group.name ?? "",
    buffIds: group.buffIds ?? [],
    monitorAll: group.monitorAll ?? false,
    columns: clampRounded(group.columns ?? 6, 1, 12),
    rows: clampRounded(group.rows ?? 3, 1, 12),
    gap: clampRounded(group.gap ?? 6, 0, 16),
    showName: group.showName ?? true,
    showTime: group.showTime ?? true,
    showLayer: group.showLayer ?? true,
  };
}

export function ensureBuffGroup(
  group: BuffGroupContent & Partial<BuffGroup>,
  index: number,
): BuffGroup {
  return {
    ...buffGroupContent(group, index),
    position: group.position ?? defaultBuffGroupPosition(index),
    iconSize: clampRounded(group.iconSize ?? 44, 24, 120),
  };
}

export function ensureBuffGroups(profile: SkillProfileContent): BuffGroup[] {
  const groups = profile.buffGroups ?? [];
  return groups.map((group, index) => ensureBuffGroup(group, index));
}

type WithoutGroupPriorities = {
  buffPriorityIds?: number[];
  buffGroups?: readonly object[];
  individualMonitorAllGroup?: object | null;
};

/** `group` without its retired priority list; the list itself, if any. */
function splitGroupPriorities(group: object): {
  group: object;
  priorities: number[] | null;
} {
  if (!("priorityBuffIds" in group)) return { group, priorities: null };
  const { priorityBuffIds, ...rest } = group as { priorityBuffIds?: unknown };
  const priorities = Array.isArray(priorityBuffIds)
    ? priorityBuffIds.filter((id): id is number => Number.isSafeInteger(id))
    : [];
  return { group: rest, priorities };
}

/**
 * Schema v12: a buff group's own priority list joins the profile's single
 * list, after the profile's picks and in group order: the order the HUD
 * already sorted by. The individual catch-all grid's list never reached the
 * HUD and goes. Group normalization no longer knows the field, so this runs
 * first wherever an older profile comes in. `profile` itself when there is
 * nothing to fold.
 */
export function foldGroupBuffPriorities<P extends WithoutGroupPriorities>(
  profile: P,
): P {
  const folded: number[] = [];
  let changed = false;
  const buffGroups = Array.isArray(profile.buffGroups)
    ? profile.buffGroups.map((group) => {
        if (!group || typeof group !== "object") return group;
        const split = splitGroupPriorities(group);
        if (split.priorities === null) return group;
        changed = true;
        folded.push(...split.priorities);
        return split.group;
      })
    : profile.buffGroups;
  let individualMonitorAllGroup = profile.individualMonitorAllGroup;
  if (
    individualMonitorAllGroup &&
    typeof individualMonitorAllGroup === "object"
  ) {
    const split = splitGroupPriorities(individualMonitorAllGroup);
    if (split.priorities !== null) {
      changed = true;
      individualMonitorAllGroup = split.group;
    }
  }
  if (!changed) return profile;
  // Only the retired field left the groups: their shape is still `P`'s.
  return {
    ...profile,
    buffPriorityIds: unique([...(profile.buffPriorityIds ?? []), ...folded]),
    buffGroups,
    ...(individualMonitorAllGroup !== undefined
      ? { individualMonitorAllGroup }
      : {}),
  } as P;
}

export function ensureIndividualMonitorAllGroup(
  profile: SkillProfileContent,
): BuffGroup | null {
  const group: (BuffGroupContent & Partial<BuffGroup>) | null | undefined =
    profile.individualMonitorAllGroup;
  if (!group) return null;
  return {
    ...ensureBuffGroup(group, 0),
    id: group.id ?? "individual_all_group",
    buffIds: [],
    monitorAll: true,
  };
}

export function ensurePanelAttrs(
  profile: SkillProfileContent | null,
): PanelAttrConfig[] {
  const current = profile?.monitoredPanelAttrs ?? [];
  const currentMap = new Map(current.map((item) => [item.attrId, item]));
  const allAttrs: PanelAttrConfig[] = [...AVAILABLE_PANEL_ATTRS];
  return allAttrs.map((item) => {
    const existing = currentMap.get(item.attrId);
    return {
      attrId: item.attrId,
      label: String(item.attrId),
      color: existing?.color ?? item.color,
      enabled: existing?.enabled ?? item.enabled,
      format: existing?.format ?? item.format,
    };
  });
}

function samePanelRowRef(a: PanelAreaRowRef, b: PanelAreaRowRef): boolean {
  return a.attrId === b.attrId;
}

export function ensurePanelAreaRowOrder(
  profile: SkillProfileContent,
  monitoredPanelAttrs?: PanelAttrConfig[],
): PanelAreaRowRef[] {
  const attrs = monitoredPanelAttrs ?? ensurePanelAttrs(profile);
  const enabledAttrIds = attrs
    .filter((item) => item.enabled)
    .map((item) => item.attrId);
  const attrIdSet = new Set(enabledAttrIds);
  const rows: PanelAreaRowRef[] = [];
  for (const row of profile.panelAreaRowOrder ?? []) {
    if (!attrIdSet.has(row.attrId)) continue;
    if (!rows.some((item) => samePanelRowRef(item, row))) {
      rows.push({ type: "attr", attrId: row.attrId });
    }
  }
  for (const attrId of enabledAttrIds) {
    const row: PanelAreaRowRef = { type: "attr", attrId };
    if (!rows.some((item) => samePanelRowRef(item, row))) {
      rows.push(row);
    }
  }
  return rows;
}

export function ensureOverlaySizes(profile: {
  overlaySizes: Partial<OverlaySizes>;
}): OverlaySizes {
  const current = profile.overlaySizes;
  return {
    skillCdGroupScale:
      current?.skillCdGroupScale ?? DEFAULT_OVERLAY_SIZES.skillCdGroupScale,
    resourceGroupScale:
      current?.resourceGroupScale ?? DEFAULT_OVERLAY_SIZES.resourceGroupScale,
    textBuffPanelScale:
      current?.textBuffPanelScale ?? DEFAULT_OVERLAY_SIZES.textBuffPanelScale,
    panelAttrGroupScale:
      current?.panelAttrGroupScale ?? DEFAULT_OVERLAY_SIZES.panelAttrGroupScale,
    customPanelGroupScale:
      current?.customPanelGroupScale ??
      DEFAULT_OVERLAY_SIZES.customPanelGroupScale,
    shieldDetailGroupScale:
      current?.shieldDetailGroupScale ??
      DEFAULT_OVERLAY_SIZES.shieldDetailGroupScale,
    buffCoverageGroupScale:
      current?.buffCoverageGroupScale ??
      DEFAULT_OVERLAY_SIZES.buffCoverageGroupScale,
    ...ensureAttributeStyle(current),
    iconBuffSizes: current?.iconBuffSizes ?? {},
    categoryIconSizes: current?.categoryIconSizes ?? {},
  };
}

export function ensureAttributeStyle(
  current?: Partial<AttributeStyle>,
): AttributeStyle {
  return {
    panelAttrGap: clampRounded(
      current?.panelAttrGap ?? DEFAULT_OVERLAY_SIZES.panelAttrGap,
      0,
      24,
    ),
    panelAttrFontSize: clampRounded(
      current?.panelAttrFontSize ?? DEFAULT_OVERLAY_SIZES.panelAttrFontSize,
      10,
      28,
    ),
    panelAttrColumnGap: clampRounded(
      current?.panelAttrColumnGap ?? DEFAULT_OVERLAY_SIZES.panelAttrColumnGap,
      0,
      240,
    ),
    panelAttrTextStyle: ensurePanelTextStyle(current?.panelAttrTextStyle),
  };
}

/** Groups stored before the kind existed are manual ones. */
export function normalizeCustomPanelGroupKind(
  kind: CustomPanelGroupKind | undefined,
): CustomPanelGroupKind {
  return kind === "seasonCultivateFactor" ? "seasonCultivateFactor" : "manual";
}

export function normalizeCustomPanelStyle(
  style: CustomPanelStyle | null | undefined,
): CustomPanelStyle {
  const base = createDefaultCustomPanelStyle();
  return {
    gap: clampRounded(style?.gap ?? base.gap, 0, 24),
    columnGap: clampRounded(style?.columnGap ?? base.columnGap, 0, 240),
    fontSize: clampRounded(style?.fontSize ?? base.fontSize, 10, 28),
    nameColor: style?.nameColor ?? base.nameColor,
    valueColor: style?.valueColor ?? base.valueColor,
    progressColor: style?.progressColor ?? base.progressColor,
    progressOpacity: clampDecimal(
      style?.progressOpacity ?? base.progressOpacity,
      0,
      1,
    ),
    ...ensurePanelTextStyle(style),
    ...ensureTextRowTrack(style),
    ...ensureTextRowLayout(style),
    // Every write path rebuilds the style through here: without this a
    // panel would stop following its shared style at the next save.
    ...ensureRowStyleRef(style),
  };
}

/**
 * The roster's panel style; also accepts the HP panel style it falls back
 * to. Its HP column always has a width: the row width, called `width`
 * before the roster drew text rows.
 */
export function normalizeRosterPanelStyle(
  style: (CustomPanelStyle & { width?: unknown }) | null | undefined,
): RosterPanelStyle {
  const { width, ...rest } = (style ?? {}) as CustomPanelStyle & {
    width?: unknown;
  };
  const normalized = normalizeCustomPanelStyle({
    ...rest,
    rowWidth: rest.rowWidth ?? (typeof width === "number" ? width : undefined),
  } as CustomPanelStyle);
  return {
    ...normalized,
    rowWidth: normalized.rowWidth ?? DEFAULT_ROSTER_PANEL_WIDTH,
  };
}

export function ensureCustomPanelStyle(
  source:
    | { customPanelStyle?: CustomPanelStyle | null | undefined }
    | null
    | undefined,
): CustomPanelStyle {
  return normalizeCustomPanelStyle(source?.customPanelStyle);
}

export function ensureFactorSlotLabels(
  labels: Record<string, string> | null | undefined,
): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [slotTemplateId, label] of Object.entries(labels ?? {})) {
    const trimmed = String(label ?? "").trim();
    if (!trimmed) continue;
    next[String(slotTemplateId)] = trimmed;
  }
  return next;
}

export function ensureTextBuffPanelStyle(
  profile: Pick<SkillProfileContent, "textBuffPanelStyle"> | null,
): TextBuffPanelStyle {
  const current = profile?.textBuffPanelStyle;
  return {
    displayMode: current?.displayMode === "classic" ? "classic" : "modern",
    ...normalizeCustomPanelStyle(current),
  };
}

export function ensureBuffCoverageEntries(
  profile: SkillProfileContent | null,
): BuffCoverageEntry[] {
  const result: BuffCoverageEntry[] = [];
  const seenBuffIds = new Set<number>();
  const seenEntryIds = new Set<string>();
  for (const [index, entry] of (profile?.buffCoverageEntries ?? []).entries()) {
    const buffId = entry?.buffId;
    // Negative ids are composite buffs.
    if (
      !Number.isSafeInteger(buffId) ||
      buffId === 0 ||
      buffId < -2_147_483_648 ||
      buffId > 2_147_483_647 ||
      seenBuffIds.has(buffId)
    ) {
      continue;
    }
    let id = entry.id?.trim() || `coverage_${index + 1}`;
    if (seenEntryIds.has(id)) id = `coverage_${buffId}_${index + 1}`;
    seenBuffIds.add(buffId);
    seenEntryIds.add(id);
    result.push({
      id,
      buffId,
      label: entry.label ?? "",
      showInLive: entry.showInLive ?? true,
    });
    if (result.length === MAX_BUFF_COVERAGE_ENTRIES) break;
  }
  return result;
}

export function ensureBuffCoverageStyle(
  profile: SkillProfileContent | null,
): BuffCoverageStyle {
  const current = profile?.buffCoverageStyle;
  const base = createDefaultBuffCoverageStyle();
  return {
    fontSize: clampRounded(current?.fontSize ?? base.fontSize, 10, 28),
    gap: clampRounded(current?.gap ?? base.gap, 0, 24),
    nameColor: current?.nameColor ?? base.nameColor,
    valueColor: current?.valueColor ?? base.valueColor,
    progressColor: current?.progressColor ?? base.progressColor,
    progressOpacity: clampDecimal(
      current?.progressOpacity ?? base.progressOpacity,
      0,
      1,
    ),
    showName: current?.showName ?? base.showName,
    showRemaining: current?.showRemaining ?? base.showRemaining,
    showCount: current?.showCount ?? base.showCount,
    showStateDot: current?.showStateDot ?? base.showStateDot,
    showProgress: current?.showProgress ?? base.showProgress,
    ...ensurePanelTextStyle(current),
  };
}

export function ensureShieldDetailStyle(
  profile: SkillProfileContent | null,
): ShieldDetailStyle {
  const current = profile?.shieldDetailStyle;
  return {
    fontSize: clampRounded(current?.fontSize ?? 11, 8, 28),
    barWidth: clampRounded(current?.barWidth ?? 160, 60, 400),
    gap: clampRounded(current?.gap ?? 3, 0, 24),
    showHpBar: current?.showHpBar ?? true,
    showTotalShieldBar: current?.showTotalShieldBar ?? true,
    showShieldEntries: current?.showShieldEntries ?? true,
    hpColor: current?.hpColor ?? "#4ade80",
    shieldColor: current?.shieldColor ?? "#60a5fa",
    healShieldColor: current?.healShieldColor ?? "#fde68a",
    ...ensurePanelTextStyle(current),
  };
}

/** The game's `lab_progress` size on the weapon resource bar. */
export const DEFAULT_RESOURCE_FONT_SIZE = 18;

export function ensureResourceTextStyle(
  profile: Pick<SkillMonitorProfile, "resourceTextStyle"> | null,
): ResourceTextStyle {
  const current = profile?.resourceTextStyle;
  return {
    fontSize: clampRounded(
      current?.fontSize ?? DEFAULT_RESOURCE_FONT_SIZE,
      10,
      36,
    ),
    color: current?.color ?? "#ffffff",
  };
}

/**
 * Fully normalizes a skill-monitor profile by backfilling every field that
 * was added after some profiles were first created (overlay text-style
 * toggles, panel-attr text style, etc.) with its default value.
 *
 * This is what makes exports and persisted storage converge on the current
 * schema instead of silently carrying stale gaps forever: the runtime reads
 * (`ensure*` above) already tolerate missing fields, but never write the
 * backfilled value back, so without this the gaps live on disk (and in any
 * exported loadout) indefinitely. Idempotent: normalizing an
 * already-normalized profile returns an equivalent value.
 */
export function normalizeSkillProfile(
  input: SkillProfileContent & {
    overlayPositions?: SkillMonitorProfile["overlayPositions"];
    overlaySizes: Partial<OverlaySizes>;
  },
): SkillMonitorProfile {
  // Rules from the retired template picker go, with their panel entries.
  const profile = dropLegacyUserCounterRules(input);
  const defaults = createDefaultSkillMonitorProfile(
    profile.name,
    profile.selectedClass,
  );
  const monitoredPanelAttrs = ensurePanelAttrs(profile);
  const normalized: SkillMonitorProfile = {
    ...defaults,
    ...profile,
    id: profile.id,
    skillCdRegions: normalizeSkillCdRegions(profile),
    monitoredPanelAttrs,
    panelAreaRowOrder: ensurePanelAreaRowOrder(profile, monitoredPanelAttrs),
    overlayPositions: {
      ...defaults.overlayPositions,
      ...profile.overlayPositions,
    },
    overlayVisibility: {
      ...defaults.overlayVisibility,
      ...profile.overlayVisibility,
    },
    overlaySizes: ensureOverlaySizes(profile),
    overlayTextStyle: ensureOverlayTextStyle(profile.overlayTextStyle),
    textBuffPanelStyle: ensureTextBuffPanelStyle(profile),
    buffCoverageEntries: ensureBuffCoverageEntries(profile),
    buffCoverageStyle: ensureBuffCoverageStyle(profile),
    buffGroups: ensureBuffGroups(profile),
    individualMonitorAllGroup: ensureIndividualMonitorAllGroup(profile),
    customPanelGroups: ensureCustomPanelGroups(profile),
  };
  // `customPanelStyle` and `shieldDetailStyle` are optional/legacy fields
  // that a brand-new profile never sets (see the `@deprecated` note on
  // `customPanelStyle`'s type). Only normalize their fields when the
  // profile already carries one — manufacturing it from nothing would
  // permanently graft a legacy field onto profiles that never had it,
  // which would in turn break the "is this still an untouched default
  // profile" check used for first-run UX.
  if (profile.customPanelStyle) {
    normalized.customPanelStyle = normalizeCustomPanelStyle(
      profile.customPanelStyle,
    );
  }
  if (profile.shieldDetailStyle) {
    normalized.shieldDetailStyle = ensureShieldDetailStyle(profile);
  }
  if (profile.resourceTextStyle) {
    normalized.resourceTextStyle = ensureResourceTextStyle(profile);
  }
  // Region 1 replaces the single-grid layout.
  delete normalized.skillCdLayout;
  return normalized;
}
