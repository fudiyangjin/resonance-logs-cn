/**
 * @file Moves every stored HUD panel position by one offset.
 *
 * Used wherever the whole layout moves at once, in every profile and layer,
 * shown or not: the one-time migration from window- to monitor-relative
 * positions, dragging empty canvas in edit mode, and following the game
 * window after it moved. Defaults that a profile never stored are filled in
 * first, so later default changes cannot move existing layouts.
 */
import {
  SETTINGS,
  type BuffGroup,
  type CustomPanelGroup,
  type MinimapPanelRect,
  type MonsterMonitorProfile,
  type MonsterOverlayPositions,
  type OverlayPositions,
  type ResourceSectionOverride,
  type SkillMonitorProfile,
} from "$lib/settings-store";
import { defaultBuffGroupPosition } from "$lib/skill-monitor-normalize";
import type { SkillCdRegion } from "$lib/skill-cd-layout";
import type { SkillDamageProfile } from "$lib/skill-damage-settings";
import { DEFAULT_OVERLAY_POSITIONS } from "../game-overlay/overlay-constants";
import { DEFAULT_MONSTER_OVERLAY_POSITIONS } from "../monster-overlay/monster-constants";
import type { Point } from "./hud-geometry";

export function offsetPoint(point: Point, offset: Point): Point {
  return { x: point.x + offset.x, y: point.y + offset.y };
}

function offsetPointMap<K extends string | number>(
  points: Partial<Record<K, Point>> | undefined,
  offset: Point,
): Partial<Record<K, Point>> {
  const result: Partial<Record<K, Point>> = {};
  for (const [key, point] of Object.entries(points ?? {}) as [K, Point][]) {
    if (point) result[key] = offsetPoint(point, offset);
  }
  return result;
}

export function offsetOverlayPositions(
  positions: Partial<OverlayPositions> | undefined,
  offset: Point,
): OverlayPositions {
  const current = { ...DEFAULT_OVERLAY_POSITIONS, ...(positions ?? {}) };
  return {
    skillCdGroup: offsetPoint(current.skillCdGroup, offset),
    resourceGroup: offsetPoint(current.resourceGroup, offset),
    textBuffPanel: offsetPoint(current.textBuffPanel, offset),
    specialBuffGroup: offsetPoint(current.specialBuffGroup, offset),
    panelAttrGroup: offsetPoint(current.panelAttrGroup, offset),
    customPanelGroup: offsetPoint(current.customPanelGroup, offset),
    shieldDetailGroup: offsetPoint(current.shieldDetailGroup, offset),
    buffCoverageGroup: offsetPoint(current.buffCoverageGroup, offset),
    iconBuffPositions: offsetPointMap(
      current.iconBuffPositions,
      offset,
    ) as OverlayPositions["iconBuffPositions"],
    categoryIconPositions: offsetPointMap(
      current.categoryIconPositions,
      offset,
    ),
  };
}

export function offsetSkillProfile(
  profile: SkillMonitorProfile,
  offset: Point,
): SkillMonitorProfile {
  const next: SkillMonitorProfile = {
    ...profile,
    overlayPositions: offsetOverlayPositions(profile.overlayPositions, offset),
    // Unstored group positions default per index, not from overlayPositions.
    buffGroups: (profile.buffGroups ?? []).map(
      (group, index): BuffGroup => ({
        ...group,
        position: offsetPoint(
          group.position ?? defaultBuffGroupPosition(index),
          offset,
        ),
      }),
    ),
  };
  if (profile.skillCdRegions) {
    next.skillCdRegions = profile.skillCdRegions.map(
      (region): SkillCdRegion =>
        region.position
          ? { ...region, position: offsetPoint(region.position, offset) }
          : region,
    );
  }
  if (profile.customPanelGroups) {
    next.customPanelGroups = profile.customPanelGroups.map(
      (group): CustomPanelGroup =>
        group.position
          ? { ...group, position: offsetPoint(group.position, offset) }
          : group,
    );
  }
  if (profile.individualMonitorAllGroup) {
    const group = profile.individualMonitorAllGroup;
    next.individualMonitorAllGroup = {
      ...group,
      position: offsetPoint(group.position ?? { x: 40, y: 310 }, offset),
    };
  }
  if (profile.resourceSectionLayouts) {
    next.resourceSectionLayouts = Object.fromEntries(
      Object.entries(profile.resourceSectionLayouts).map(
        ([key, layout]): [string, ResourceSectionOverride] => [
          key,
          layout.position
            ? { ...layout, position: offsetPoint(layout.position, offset) }
            : layout,
        ],
      ),
    );
  }
  return next;
}

export function offsetMonsterPositions(
  positions: Partial<MonsterOverlayPositions> | undefined,
  offset: Point,
): MonsterOverlayPositions {
  return offsetPointMap(
    { ...DEFAULT_MONSTER_OVERLAY_POSITIONS, ...(positions ?? {}) },
    offset,
  ) as MonsterOverlayPositions;
}

export function offsetDamageProfile(
  profile: SkillDamageProfile,
  offset: Point,
): SkillDamageProfile {
  return {
    ...profile,
    groups: profile.groups.map((group) => ({
      ...group,
      layout: {
        ...group.layout,
        x: group.layout.x + offset.x,
        y: group.layout.y + offset.y,
      },
    })),
  };
}

export function offsetMinimapPanel(
  panel: MinimapPanelRect,
  offset: Point,
): MinimapPanelRect {
  return { ...panel, x: panel.x + offset.x, y: panel.y + offset.y };
}

/** Every stored HUD layout, across all profiles of every layer. */
export type HudLayouts = {
  skillProfiles: SkillMonitorProfile[];
  /** Mirror of the active monster profile; its slot in `profiles` may lag. */
  monsterPositions: Partial<MonsterOverlayPositions> | undefined;
  monsterProfiles: MonsterMonitorProfile[];
  damageProfiles: SkillDamageProfile[];
  mapPanel: MinimapPanelRect;
  infoPanel: MinimapPanelRect;
};

export function offsetHudLayouts(
  layouts: HudLayouts,
  offset: Point,
): HudLayouts {
  return {
    skillProfiles: layouts.skillProfiles.map((profile) =>
      offsetSkillProfile(profile, offset),
    ),
    monsterPositions: offsetMonsterPositions(layouts.monsterPositions, offset),
    monsterProfiles: layouts.monsterProfiles.map((profile) => ({
      ...profile,
      overlayPositions: offsetMonsterPositions(
        profile.overlayPositions,
        offset,
      ),
    })),
    damageProfiles: layouts.damageProfiles.map((profile) =>
      offsetDamageProfile(profile, offset),
    ),
    mapPanel: offsetMinimapPanel(layouts.mapPanel, offset),
    infoPanel: offsetMinimapPanel(layouts.infoPanel, offset),
  };
}

/** Moves the whole HUD layout, in every profile, by `offset`. */
export function applyHudLayoutOffset(offset: Point): void {
  if (offset.x === 0 && offset.y === 0) return;
  const skill = SETTINGS.skillMonitor.state;
  const monster = SETTINGS.monsterMonitor.state;
  const damage = SETTINGS.monitoring.state.skillDamage;
  const minimap = SETTINGS.minimap.state;
  const next = offsetHudLayouts(
    {
      skillProfiles: skill.profiles,
      monsterPositions: monster.overlayPositions,
      monsterProfiles: monster.profiles,
      damageProfiles: damage.profiles,
      mapPanel: minimap.mapPanel,
      infoPanel: minimap.infoPanel,
    },
    offset,
  );
  skill.profiles = next.skillProfiles;
  Object.assign(monster, {
    overlayPositions: next.monsterPositions,
    profiles: next.monsterProfiles,
  });
  damage.profiles = next.damageProfiles;
  Object.assign(minimap, {
    mapPanel: next.mapPanel,
    infoPanel: next.infoPanel,
  });
}
