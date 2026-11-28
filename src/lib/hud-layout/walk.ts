/**
 * @file Applies one layout transform to every stored HUD position and size.
 *
 * Used wherever the whole layout changes at once, in every profile and
 * layer, shown or not: the one-time migration from window- to
 * monitor-relative positions and dragging empty canvas in edit mode (plain
 * moves), and following the game window after it moved or was resized.
 * Defaults that a profile never stored are filled in first, so later default
 * changes cannot move existing layouts. Shared items transform the same
 * fields through `ItemKind.relayout` (`share/relayout.test.ts` checks both
 * agree).
 */
import {
  SETTINGS,
  type BuffGroup,
  type CustomPanelGroup,
  type MinimapPanelRect,
  type MonsterMonitorProfile,
  type MonsterMonitorProfileData,
  type MonsterOverlayPositions,
  type MonsterOverlaySizes,
  type OverlayPositions,
  type OverlaySizes,
  type ResourceSectionOverride,
  type SkillMonitorProfile,
  type TeammateCdSlotLayout,
} from "$lib/settings-store";
import type { SkillCdRegion } from "$lib/skill-cd-layout";
import type {
  SkillDamageLayout,
  SkillDamageProfile,
} from "$lib/skill-damage-settings";
import {
  defaultBuffGroupPosition,
  ensureOverlaySizes,
} from "$lib/skill-monitor-normalize";
import { DEFAULT_OVERLAY_POSITIONS } from "../../routes/game-overlay/overlay-constants";
import {
  DEFAULT_MONSTER_OVERLAY_POSITIONS,
  DEFAULT_MONSTER_OVERLAY_SIZES,
} from "../../routes/monster-overlay/monster-constants";
import {
  DEFAULT_ICON_SIZE,
  type LayoutPoint,
  type LayoutTransform,
} from "./transform";

type SkillProfileData = Omit<SkillMonitorProfile, "id">;

function pointMap<K extends string | number>(
  points: Partial<Record<K, LayoutPoint>> | undefined,
  t: LayoutTransform,
): Partial<Record<K, LayoutPoint>> {
  const result: Partial<Record<K, LayoutPoint>> = {};
  for (const [key, point] of Object.entries(points ?? {}) as [
    K,
    LayoutPoint,
  ][]) {
    if (point) result[key] = t.point(point);
  }
  return result;
}

/**
 * Icon sizes after `t`: every stored size, plus the default size of icons
 * placed without one, so a placed icon scales with its position.
 */
export function transformIconSizes<K extends string | number>(
  sizes: Partial<Record<K, number>> | undefined,
  placed: Partial<Record<K, LayoutPoint>> | undefined,
  t: LayoutTransform,
): Partial<Record<K, number>> {
  const result: Partial<Record<K, number>> = {};
  for (const key of Object.keys(placed ?? {}) as K[]) {
    result[key] = t.icon(sizes?.[key] ?? DEFAULT_ICON_SIZE);
  }
  for (const [key, size] of Object.entries(sizes ?? {}) as [K, number][]) {
    if (typeof size === "number") result[key] = t.icon(size);
  }
  return result;
}

export function transformOverlayPositions(
  positions: Partial<OverlayPositions> | undefined,
  t: LayoutTransform,
): OverlayPositions {
  const current = { ...DEFAULT_OVERLAY_POSITIONS, ...(positions ?? {}) };
  return {
    skillCdGroup: t.point(current.skillCdGroup),
    resourceGroup: t.point(current.resourceGroup),
    textBuffPanel: t.point(current.textBuffPanel),
    specialBuffGroup: t.point(current.specialBuffGroup),
    panelAttrGroup: t.point(current.panelAttrGroup),
    customPanelGroup: t.point(current.customPanelGroup),
    shieldDetailGroup: t.point(current.shieldDetailGroup),
    buffCoverageGroup: t.point(current.buffCoverageGroup),
    iconBuffPositions: pointMap(
      current.iconBuffPositions,
      t,
    ) as OverlayPositions["iconBuffPositions"],
    categoryIconPositions: pointMap(current.categoryIconPositions, t),
  };
}

/** The panel scales of `overlaySizes`; the rest sizes the panel's content. */
const SKILL_PANEL_SCALES = [
  "skillCdGroupScale",
  "resourceGroupScale",
  "textBuffPanelScale",
  "panelAttrGroupScale",
  "customPanelGroupScale",
  "shieldDetailGroupScale",
  "buffCoverageGroupScale",
] as const satisfies readonly (keyof OverlaySizes)[];

export function transformOverlaySizes<S extends Partial<OverlaySizes>>(
  sizes: S,
  positions: Partial<OverlayPositions> | undefined,
  t: LayoutTransform,
): S {
  const next: S = { ...sizes };
  for (const key of SKILL_PANEL_SCALES) {
    const value = sizes[key];
    if (typeof value === "number") next[key] = t.scale(value);
  }
  next.iconBuffSizes = transformIconSizes(
    sizes.iconBuffSizes,
    positions?.iconBuffPositions,
    t,
  ) as OverlaySizes["iconBuffSizes"];
  next.categoryIconSizes = transformIconSizes(
    sizes.categoryIconSizes,
    positions?.categoryIconPositions,
    t,
  );
  return next;
}

type Placed = { position?: LayoutPoint | undefined };

/** An icon grid; a group that never stored a position sits at `fallback`. */
export function transformBuffGroup<
  G extends Pick<BuffGroup, "position" | "iconSize">,
>(group: G, fallback: LayoutPoint, t: LayoutTransform): G {
  return {
    ...group,
    position: t.point(group.position ?? fallback),
    iconSize: t.icon(group.iconSize),
  };
}

export function transformSkillCdRegion<
  R extends Placed & Pick<SkillCdRegion, "scale">,
>(region: R, t: LayoutTransform): R {
  return {
    ...region,
    ...(region.position ? { position: t.point(region.position) } : {}),
    ...(typeof region.scale === "number"
      ? { scale: t.scale(region.scale) }
      : {}),
  };
}

export function transformCustomPanelGroup<
  G extends Placed & Pick<CustomPanelGroup, "scale">,
>(group: G, t: LayoutTransform): G {
  return {
    ...group,
    ...(group.position ? { position: t.point(group.position) } : {}),
    scale: t.scale(group.scale ?? 1),
  };
}

/** Stored fields only: missing ones follow the resource group. */
export function transformResourceSections(
  layouts: Record<string, ResourceSectionOverride>,
  t: LayoutTransform,
): Record<string, ResourceSectionOverride> {
  return Object.fromEntries(
    Object.entries(layouts).map(([key, layout]) => [
      key,
      {
        ...layout,
        ...(layout.position ? { position: t.point(layout.position) } : {}),
        ...(typeof layout.scale === "number"
          ? { scale: t.scale(layout.scale) }
          : {}),
      },
    ]),
  );
}

export const INDIVIDUAL_ALL_GROUP_POSITION = { x: 40, y: 310 };

export function transformSkillProfile<P extends SkillProfileData>(
  profile: P,
  t: LayoutTransform,
): P {
  const next: P = {
    ...profile,
    overlayPositions: transformOverlayPositions(profile.overlayPositions, t),
    // Unstored group positions default per index, not from overlayPositions.
    buffGroups: (profile.buffGroups ?? []).map(
      (group, index): BuffGroup =>
        transformBuffGroup(group, defaultBuffGroupPosition(index), t),
    ),
  };
  if (t.resizes) {
    next.overlaySizes = transformOverlaySizes(
      ensureOverlaySizes(profile),
      profile.overlayPositions,
      t,
    );
  }
  if (profile.skillCdRegions) {
    next.skillCdRegions = profile.skillCdRegions.map((region) =>
      transformSkillCdRegion(region, t),
    );
  }
  if (profile.customPanelGroups) {
    next.customPanelGroups = profile.customPanelGroups.map((group) =>
      transformCustomPanelGroup(group, t),
    );
  }
  if (profile.individualMonitorAllGroup) {
    next.individualMonitorAllGroup = transformBuffGroup(
      profile.individualMonitorAllGroup,
      INDIVIDUAL_ALL_GROUP_POSITION,
      t,
    );
  }
  if (profile.resourceSectionLayouts) {
    next.resourceSectionLayouts = transformResourceSections(
      profile.resourceSectionLayouts,
      t,
    );
  }
  return next;
}

export function transformMonsterPositions(
  positions: Partial<MonsterOverlayPositions> | undefined,
  t: LayoutTransform,
): MonsterOverlayPositions {
  return pointMap(
    { ...DEFAULT_MONSTER_OVERLAY_POSITIONS, ...(positions ?? {}) },
    t,
  ) as MonsterOverlayPositions;
}

/** Defaults filled in, like the positions. */
export function transformMonsterSizes(
  sizes: Partial<MonsterOverlaySizes> | undefined,
  t: LayoutTransform,
): MonsterOverlaySizes {
  const current = { ...DEFAULT_MONSTER_OVERLAY_SIZES, ...(sizes ?? {}) };
  return Object.fromEntries(
    Object.entries(current).map(([key, value]) => [key, t.scale(value)]),
  ) as MonsterOverlaySizes;
}

/** The team-panel slot grid lines up with the game's own team panel. */
export function transformTeammateSlots(
  slots: TeammateCdSlotLayout,
  t: LayoutTransform,
): TeammateCdSlotLayout {
  return {
    ...slots,
    iconSize: t.length(slots.iconSize),
    iconGap: t.length(slots.iconGap),
    five: { ...slots.five, rowPitch: t.length(slots.five.rowPitch) },
    twenty: {
      ...slots.twenty,
      rowPitch: t.length(slots.twenty.rowPitch),
      columnOffset: t.length(slots.twenty.columnOffset),
      blockOffset: t.length(slots.twenty.blockOffset),
    },
  };
}

type MonsterLayoutFields = Pick<
  MonsterMonitorProfileData,
  "overlayPositions" | "overlaySizes" | "teammateCdPanelStyle"
>;

/** A monster profile, or the store's mirror of the active one. */
export function transformMonsterProfile<P extends MonsterLayoutFields>(
  profile: P,
  t: LayoutTransform,
): P {
  const next: P = {
    ...profile,
    overlayPositions: transformMonsterPositions(profile.overlayPositions, t),
  };
  if (t.resizes) {
    next.overlaySizes = transformMonsterSizes(profile.overlaySizes, t);
    const style = profile.teammateCdPanelStyle;
    if (style?.slots) {
      next.teammateCdPanelStyle = {
        ...style,
        slots: transformTeammateSlots(style.slots, t),
      };
    }
  }
  return next;
}

export function transformDamageLayout(
  layout: SkillDamageLayout,
  t: LayoutTransform,
): SkillDamageLayout {
  const { x, y } = t.point(layout);
  return { ...layout, x, y, scale: t.scale(layout.scale) };
}

export function transformDamageProfile<
  P extends Pick<SkillDamageProfile, "groups">,
>(profile: P, t: LayoutTransform): P {
  return {
    ...profile,
    groups: profile.groups.map((group) => ({
      ...group,
      layout: transformDamageLayout(group.layout, t),
    })),
  };
}

export function transformMinimapPanel(
  panel: MinimapPanelRect,
  t: LayoutTransform,
): MinimapPanelRect {
  const { x, y } = t.point(panel);
  return { ...panel, x, y, scale: t.scale(panel.scale) };
}

/** Every stored HUD layout, across all profiles of every layer. */
export type HudLayouts = {
  skillProfiles: SkillMonitorProfile[];
  /** The store's mirror of the active monster profile; its slot in
   * `profiles` may lag. */
  monsterMirror: MonsterLayoutFields;
  monsterProfiles: MonsterMonitorProfile[];
  damageProfiles: SkillDamageProfile[];
  mapPanel: MinimapPanelRect;
  infoPanel: MinimapPanelRect;
};

export function transformHudLayouts(
  layouts: HudLayouts,
  t: LayoutTransform,
): HudLayouts {
  return {
    skillProfiles: layouts.skillProfiles.map((profile) =>
      transformSkillProfile(profile, t),
    ),
    monsterMirror: transformMonsterProfile(layouts.monsterMirror, t),
    monsterProfiles: layouts.monsterProfiles.map((profile) =>
      transformMonsterProfile(profile, t),
    ),
    damageProfiles: layouts.damageProfiles.map((profile) =>
      transformDamageProfile(profile, t),
    ),
    mapPanel: transformMinimapPanel(layouts.mapPanel, t),
    infoPanel: transformMinimapPanel(layouts.infoPanel, t),
  };
}

/** Moves (and for a resize, scales) the whole HUD layout, in every profile. */
export function applyHudLayoutTransform(t: LayoutTransform): void {
  const skill = SETTINGS.skillMonitor.state;
  const monster = SETTINGS.monsterMonitor.state;
  const damage = SETTINGS.monitoring.state.skillDamage;
  const minimap = SETTINGS.minimap.state;
  const next = transformHudLayouts(
    {
      skillProfiles: skill.profiles,
      monsterMirror: {
        overlayPositions: monster.overlayPositions,
        overlaySizes: monster.overlaySizes,
        teammateCdPanelStyle: monster.teammateCdPanelStyle,
      },
      monsterProfiles: monster.profiles,
      damageProfiles: damage.profiles,
      mapPanel: minimap.mapPanel,
      infoPanel: minimap.infoPanel,
    },
    t,
  );
  skill.profiles = next.skillProfiles;
  Object.assign(monster, {
    ...next.monsterMirror,
    profiles: next.monsterProfiles,
  });
  damage.profiles = next.damageProfiles;
  Object.assign(minimap, {
    mapPanel: next.mapPanel,
    infoPanel: next.infoPanel,
  });
}
