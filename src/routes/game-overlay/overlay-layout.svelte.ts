import {
  DEFAULT_OVERLAY_POSITIONS,
  DEFAULT_OVERLAY_SIZES,
} from "./overlay-constants";
import { type BuffCategoryKey } from "$lib/config/buff-name-table";
import {
  activeProfile,
  updateActiveProfile,
} from "./overlay-profile.svelte.js";
import { defaultBuffGroupPosition } from "$lib/skill-monitor-normalize";
import {
  resetResourceSectionLayouts,
  updateResourceSectionLayout,
} from "$lib/resource-sections";
import type { ResourceSectionOverride } from "$lib/settings-store";
import { iconDisplayBuffs } from "./overlay-display.svelte.js";
import {
  resetSkillCdRegionPositions,
  resetSkillCdRegionScales,
  setSkillCdRegionLayout,
  type SkillCdPoint,
} from "$lib/skill-cd-layout";
import type { IconBuffDisplay, OverlayScaleKey } from "./overlay-types";
import {
  ensureBuffGroups,
  ensureCustomPanelGroups,
  ensureIndividualMonitorAllGroup,
  ensureOverlayPositions,
  ensureOverlaySizes,
} from "./overlay-utils";

type OverlayPositionKey = keyof Omit<
  typeof DEFAULT_OVERLAY_POSITIONS,
  "iconBuffPositions" | "categoryIconPositions" | "skillCdGroup"
>;
type OverlaySizeKey = OverlayScaleKey;

function clampGroupScale(value: number) {
  return Math.max(0.5, Math.min(2.5, value));
}

function clampIconSize(value: number) {
  return Math.max(24, Math.min(120, Math.round(value)));
}

function updateOverlaySizes(
  updater: (
    sizes: ReturnType<typeof ensureOverlaySizes>,
  ) => ReturnType<typeof ensureOverlaySizes>,
) {
  updateActiveProfile((profile) => ({
    ...profile,
    overlaySizes: updater(ensureOverlaySizes(profile)),
  }));
}

function updateOverlayPositions(
  updater: (
    positions: ReturnType<typeof ensureOverlayPositions>,
  ) => ReturnType<typeof ensureOverlayPositions>,
) {
  updateActiveProfile((profile) => ({
    ...profile,
    overlayPositions: updater(ensureOverlayPositions(profile)),
  }));
}

function updateBuffGroups(
  updater: (
    groups: ReturnType<typeof ensureBuffGroups>,
  ) => ReturnType<typeof ensureBuffGroups>,
) {
  updateActiveProfile((profile) => ({
    ...profile,
    buffGroups: updater(ensureBuffGroups(profile)),
  }));
}

function updateCustomPanelGroups(
  updater: (
    groups: ReturnType<typeof ensureCustomPanelGroups>,
  ) => ReturnType<typeof ensureCustomPanelGroups>,
) {
  updateActiveProfile((profile) => ({
    ...profile,
    customPanelGroups: updater(ensureCustomPanelGroups(profile)),
    inlineBuffEntries: [],
  }));
}

function updateIndividualAllGroup(
  updater: (
    group: NonNullable<ReturnType<typeof ensureIndividualMonitorAllGroup>>,
  ) => NonNullable<ReturnType<typeof ensureIndividualMonitorAllGroup>>,
) {
  updateActiveProfile((profile) => {
    const group = ensureIndividualMonitorAllGroup(profile);
    if (!group) return profile;
    return {
      ...profile,
      individualMonitorAllGroup: updater(group),
    };
  });
}

export function getOverlayPositions() {
  const profile = activeProfile();
  if (!profile) return DEFAULT_OVERLAY_POSITIONS;
  return ensureOverlayPositions(profile);
}

export function getOverlaySizes() {
  const profile = activeProfile();
  if (!profile) return DEFAULT_OVERLAY_SIZES;
  return ensureOverlaySizes(profile);
}

export function getGroupPosition(key: OverlayPositionKey) {
  return getOverlayPositions()[key];
}

export function getIconBuffPosition(baseId: number) {
  const positions = getOverlayPositions();
  const cached = positions.iconBuffPositions[baseId];
  if (cached) return cached;
  const idx = iconDisplayBuffs().findIndex((buff) => buff.baseId === baseId);
  return {
    x: 40 + (idx % 8) * 58,
    y: 310 + Math.floor(idx / 8) * 64,
  };
}

export function getCategoryIconPosition(
  categoryKey: BuffCategoryKey,
  fallbackIndex = 0,
) {
  const positions = getOverlayPositions();
  const cached = positions.categoryIconPositions?.[categoryKey];
  if (cached) return cached;
  return {
    x: 40 + (fallbackIndex % 8) * 58,
    y: 310 + Math.floor(fallbackIndex / 8) * 64,
  };
}

export function getGroupScale(key: OverlaySizeKey): number {
  return getOverlaySizes()[key];
}

export function setGroupScale(key: OverlaySizeKey, value: number) {
  const nextValue = clampGroupScale(value);
  updateOverlaySizes((sizes) => ({
    ...sizes,
    [key]: nextValue,
  }));
}

export function getIconBuffSize(baseId: number): number {
  return getOverlaySizes().iconBuffSizes[baseId] ?? 44;
}

export function getCategoryIconSize(categoryKey: BuffCategoryKey): number {
  return getOverlaySizes().categoryIconSizes?.[categoryKey] ?? 44;
}

export function getDisplayIconSize(buff: IconBuffDisplay): number {
  if (buff.categoryKey) {
    return getCategoryIconSize(buff.categoryKey);
  }
  return getIconBuffSize(buff.baseId);
}

export function setIconBuffSize(baseId: number, value: number) {
  const nextValue = clampIconSize(value);
  updateOverlaySizes((sizes) => ({
    ...sizes,
    iconBuffSizes: {
      ...sizes.iconBuffSizes,
      [baseId]: nextValue,
    },
  }));
}

export function setGroupPosition(
  key: OverlayPositionKey,
  nextPos: { x: number; y: number },
) {
  updateOverlayPositions((positions) => ({
    ...positions,
    [key]: nextPos,
  }));
}

export function setIconBuffPosition(
  baseId: number,
  nextPos: { x: number; y: number },
) {
  updateOverlayPositions((positions) => ({
    ...positions,
    iconBuffPositions: {
      ...positions.iconBuffPositions,
      [baseId]: nextPos,
    },
  }));
}

export function setCategoryIconPosition(
  categoryKey: BuffCategoryKey,
  nextPos: { x: number; y: number },
) {
  updateOverlayPositions((positions) => ({
    ...positions,
    categoryIconPositions: {
      ...(positions.categoryIconPositions ?? {}),
      [categoryKey]: nextPos,
    },
  }));
}

export function setBuffGroupPosition(
  groupId: string,
  nextPos: { x: number; y: number },
) {
  updateBuffGroups((groups) =>
    groups.map((group) =>
      group.id === groupId ? { ...group, position: nextPos } : group,
    ),
  );
}

export function setBuffGroupIconSize(groupId: string, value: number) {
  const nextValue = clampIconSize(value);
  updateBuffGroups((groups) =>
    groups.map((group) =>
      group.id === groupId ? { ...group, iconSize: nextValue } : group,
    ),
  );
}

function updateSkillCdRegion(
  regionId: string,
  patch: { position?: SkillCdPoint; scale?: number },
) {
  updateActiveProfile((profile) => ({
    ...profile,
    skillCdRegions: setSkillCdRegionLayout(profile, regionId, patch),
  }));
}

export function setSkillCdRegionPosition(
  regionId: string,
  nextPos: SkillCdPoint,
) {
  updateSkillCdRegion(regionId, { position: nextPos });
}

export function setSkillCdRegionScale(regionId: string, value: number) {
  updateSkillCdRegion(regionId, { scale: value });
}

export function setCustomPanelGroupPosition(
  groupId: string,
  nextPos: { x: number; y: number },
) {
  updateCustomPanelGroups((groups) =>
    groups.map((group) =>
      group.id === groupId ? { ...group, position: nextPos } : group,
    ),
  );
}

export function setCustomPanelGroupScale(groupId: string, value: number) {
  const nextValue = clampGroupScale(value);
  updateCustomPanelGroups((groups) =>
    groups.map((group) =>
      group.id === groupId ? { ...group, scale: nextValue } : group,
    ),
  );
}

export function setResourceSectionPosition(
  key: string,
  nextPos: { x: number; y: number },
) {
  updateActiveProfile((profile) =>
    updateResourceSectionLayout(profile, key, { position: nextPos }),
  );
}

export function setResourceSectionScale(key: string, value: number) {
  const nextValue = clampGroupScale(value);
  updateActiveProfile((profile) =>
    updateResourceSectionLayout(profile, key, { scale: nextValue }),
  );
}

export function setResourceSectionVisible(key: string, visible: boolean) {
  updateActiveProfile((profile) =>
    updateResourceSectionLayout(profile, key, { visible }),
  );
}

export function setIndividualAllGroupPosition(nextPos: {
  x: number;
  y: number;
}) {
  updateIndividualAllGroup((group) => ({
    ...group,
    position: nextPos,
  }));
}

export function setIndividualAllGroupIconSize(value: number) {
  const nextValue = clampIconSize(value);
  updateIndividualAllGroup((group) => ({
    ...group,
    iconSize: nextValue,
  }));
}

export function setCategoryIconSize(
  categoryKey: BuffCategoryKey,
  value: number,
) {
  const nextValue = clampIconSize(value);
  updateOverlaySizes((sizes) => ({
    ...sizes,
    categoryIconSizes: {
      ...(sizes.categoryIconSizes ?? {}),
      [categoryKey]: nextValue,
    },
  }));
}

export function resetOverlaySizes() {
  updateActiveProfile((profile) => ({
    ...profile,
    overlaySizes: { ...DEFAULT_OVERLAY_SIZES },
    skillCdRegions: resetSkillCdRegionScales(profile),
    resourceSectionLayouts: resetResourceSectionLayouts(
      profile.resourceSectionLayouts,
      ["scale"],
    ),
    customPanelGroups: ensureCustomPanelGroups(profile).map((group) => ({
      ...group,
      scale: 1,
    })),
    inlineBuffEntries: [],
  }));
}

export function resetOverlayPositions() {
  updateActiveProfile((profile) => ({
    ...profile,
    overlayPositions: { ...DEFAULT_OVERLAY_POSITIONS },
    skillCdRegions: resetSkillCdRegionPositions(profile),
    resourceSectionLayouts: resetResourceSectionLayouts(
      profile.resourceSectionLayouts,
      ["position"],
    ),
    customPanelGroups: ensureCustomPanelGroups(profile).map((group, index) => ({
      ...group,
      position: {
        x: DEFAULT_OVERLAY_POSITIONS.customPanelGroup.x + index * 40,
        y: DEFAULT_OVERLAY_POSITIONS.customPanelGroup.y + index * 40,
      },
    })),
    inlineBuffEntries: [],
    // Unset positions fall back to per-index defaults that do not overlap.
    buffGroups: ensureBuffGroups(profile).map((group, index) => ({
      ...group,
      position: defaultBuffGroupPosition(index),
    })),
    individualMonitorAllGroup: profile.individualMonitorAllGroup
      ? {
          ...profile.individualMonitorAllGroup,
          position: { ...DEFAULT_INDIVIDUAL_ALL_GROUP_POSITION },
        }
      : null,
  }));
}

const DEFAULT_ICON_SIZE = 44;
const DEFAULT_INDIVIDUAL_ALL_GROUP_POSITION = { x: 40, y: 310 };

/** One fixed panel back to its default place and scale. */
export function resetGroupLayout(
  key: OverlayPositionKey,
  scaleKey: OverlaySizeKey,
) {
  updateActiveProfile((profile) => ({
    ...profile,
    overlayPositions: {
      ...ensureOverlayPositions(profile),
      [key]: { ...DEFAULT_OVERLAY_POSITIONS[key] },
    },
    overlaySizes: {
      ...ensureOverlaySizes(profile),
      [scaleKey]: DEFAULT_OVERLAY_SIZES[scaleKey],
    },
  }));
}

export function resetSkillCdRegionLayout(regionId: string) {
  updateActiveProfile((profile) => {
    const defaults = resetSkillCdRegionPositions(profile).find(
      (region) => region.id === regionId,
    );
    if (!defaults) return profile;
    return {
      ...profile,
      skillCdRegions: setSkillCdRegionLayout(profile, regionId, {
        position: defaults.position,
        scale: 1,
      }),
    };
  });
}

export function resetCustomPanelGroupLayout(groupId: string) {
  updateCustomPanelGroups((groups) =>
    groups.map((group, index) =>
      group.id === groupId
        ? {
            ...group,
            position: {
              x: DEFAULT_OVERLAY_POSITIONS.customPanelGroup.x + index * 40,
              y: DEFAULT_OVERLAY_POSITIONS.customPanelGroup.y + index * 40,
            },
            scale: 1,
          }
        : group,
    ),
  );
}

/** Drops the stored position and scale so the stacked default applies again. */
export function resetResourceSectionLayout(key: string) {
  updateActiveProfile((profile) => {
    const stored = profile.resourceSectionLayouts?.[key];
    if (!stored) return profile;
    const next: ResourceSectionOverride = { ...stored };
    delete next.position;
    delete next.scale;
    return {
      ...profile,
      resourceSectionLayouts: {
        ...profile.resourceSectionLayouts,
        [key]: next,
      },
    };
  });
}

export function resetBuffGroupLayout(groupId: string) {
  updateBuffGroups((groups) =>
    groups.map((group, index) =>
      group.id === groupId
        ? {
            ...group,
            position: defaultBuffGroupPosition(index),
            iconSize: DEFAULT_ICON_SIZE,
          }
        : group,
    ),
  );
}

export function resetIndividualAllGroupLayout() {
  updateIndividualAllGroup((group) => ({
    ...group,
    position: { ...DEFAULT_INDIVIDUAL_ALL_GROUP_POSITION },
    iconSize: DEFAULT_ICON_SIZE,
  }));
}

/** Forgets one icon's stored place and size; it falls back to the icon grid. */
export function resetIconLayout(
  icon: { baseId: number } | { categoryKey: BuffCategoryKey },
) {
  updateActiveProfile((profile) => {
    const positions = ensureOverlayPositions(profile);
    const sizes = ensureOverlaySizes(profile);
    if ("categoryKey" in icon) {
      const categoryPositions = { ...(positions.categoryIconPositions ?? {}) };
      const categorySizes = { ...(sizes.categoryIconSizes ?? {}) };
      delete categoryPositions[icon.categoryKey];
      delete categorySizes[icon.categoryKey];
      return {
        ...profile,
        overlayPositions: {
          ...positions,
          categoryIconPositions: categoryPositions,
        },
        overlaySizes: { ...sizes, categoryIconSizes: categorySizes },
      };
    }
    const iconPositions = { ...positions.iconBuffPositions };
    const iconSizes = { ...sizes.iconBuffSizes };
    delete iconPositions[icon.baseId];
    delete iconSizes[icon.baseId];
    return {
      ...profile,
      overlayPositions: { ...positions, iconBuffPositions: iconPositions },
      overlaySizes: { ...sizes, iconBuffSizes: iconSizes },
    };
  });
}
