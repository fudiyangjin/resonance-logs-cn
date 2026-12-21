/** Pure coordinate transforms for the portable share format. */
import {
  type BuffGroup,
  type CustomPanelGroup,
  type MonsterOverlayPositions,
  type MonsterOverlaySizes,
  type OverlayPositions,
  type OverlaySizes,
  type ResourceSectionOverride,
} from "$lib/settings-store";
import type { SkillCdRegion } from "$lib/skill-cd-layout";
import type { SkillDamageLayout } from "$lib/skill-damage-settings";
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

export function transformDamageLayout(
  layout: SkillDamageLayout,
  t: LayoutTransform,
): SkillDamageLayout {
  const { x, y } = t.point(layout);
  return { ...layout, x, y, scale: t.scale(layout.scale) };
}
