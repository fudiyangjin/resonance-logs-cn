/** Runtime defaults for the active skill profile. Nothing is persisted here. */
import type { Point } from "$lib/settings-store";
import { resetLayer } from "$lib/hud-layout/layouts.svelte";
import { defaultBuffGroupPosition } from "$lib/skill-monitor-normalize";
import { initialRegionPosition } from "$lib/skill-cd-layout";
import { initialCustomPanelPosition } from "$lib/custom-panel-utils";
import {
  individualModeIconBuffs,
  normalizedBuffGroups,
} from "./overlay-display.svelte";
import {
  customPanelGroups,
  resourceSections,
  skillCdRegions,
} from "./overlay-profile.svelte";

// The configured order supplies defaults only. Moving or reordering a group
// never changes the id under which its own layout is stored.
const groupDefaults = $derived.by(() => {
  const positions: Record<string, Point> = {};
  skillCdRegions().forEach((region, index) => {
    positions[`game:skillCd:${region.id}`] = initialRegionPosition(index);
  });
  customPanelGroups().forEach((group, index) => {
    positions[`game:customPanel:${group.id}`] =
      initialCustomPanelPosition(index);
  });
  resourceSections().forEach((section) => {
    positions[`game:resource:${section.key}`] = section.layout.position;
  });
  normalizedBuffGroups().forEach((group, index) => {
    positions[`game:buffGroup:${group.id}`] = defaultBuffGroupPosition(index);
  });
  return positions;
});

export function defaultGroupPosition(id: string): Point {
  return groupDefaults[id] ?? { x: 0, y: 0 };
}

// The rendered list puts category icons after explicit picks. Both use the
// same grid so they cannot claim the same cell when a category becomes active.
const iconIndices = $derived.by(() => {
  const indices: Record<string, number> = {};
  individualModeIconBuffs().forEach(({ categoryKey, baseId }, index) => {
    const key = categoryKey
      ? `game:category:${categoryKey}`
      : `game:buff:${baseId}`;
    indices[key] = index;
  });
  return indices;
});

export function defaultIconPosition(id: string): Point {
  const index = iconIndices[id] ?? 0;
  return {
    x: 40 + (index % 8) * 58,
    y: 310 + Math.floor(index / 8) * 64,
  };
}

export function resetOverlayPositions() {
  resetLayer("game", "position");
}

export function resetOverlaySizes() {
  resetLayer("game", "size");
}
