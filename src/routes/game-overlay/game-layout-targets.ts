/**
 * @file The game (skill monitor) layer's movable panels as HUD layout targets.
 *
 * Every target captures only an id and reads the active profile through the
 * existing getters, so it stays valid when the profile or the panel list is
 * re-derived. Writes go through the existing setters in `overlay-layout`.
 */
import {
  getBuffCategoryLabel,
  resolveBuffDisplayName,
  type BuffCategoryKey,
} from "$lib/config/buff-name-table";
import { t, type MessageKey } from "$lib/i18n/index.svelte";
import type { Point } from "../hud-overlay/hud-geometry";
import {
  iconSize,
  scaleSize,
  type HudLayoutTarget,
} from "../hud-overlay/layout-target";
import {
  individualModeIconBuffs,
  individualMonitorAllGroup,
  normalizedBuffGroups,
} from "./overlay-display.svelte.js";
import {
  getCategoryIconPosition,
  getCategoryIconSize,
  getGroupPosition,
  getGroupScale,
  getIconBuffPosition,
  getIconBuffSize,
  getOverlayPositions,
  resetBuffGroupLayout,
  resetCustomPanelGroupLayout,
  resetGroupLayout,
  resetIconLayout,
  resetIndividualAllGroupLayout,
  resetResourceSectionLayout,
  resetSkillCdRegionLayout,
  setBuffGroupIconSize,
  setBuffGroupPosition,
  setCategoryIconPosition,
  setCategoryIconSize,
  setCustomPanelGroupPosition,
  setCustomPanelGroupScale,
  setGroupPosition,
  setGroupScale,
  setIconBuffPosition,
  setIconBuffSize,
  setIndividualAllGroupIconSize,
  setIndividualAllGroupPosition,
  setResourceSectionPosition,
  setResourceSectionScale,
  setSkillCdRegionPosition,
  setSkillCdRegionScale,
} from "./overlay-layout.svelte.js";
import {
  buffAliases,
  customPanelGroups,
  resourceSections,
  skillCdRegions,
  updateActiveProfile,
} from "./overlay-profile.svelte.js";
import type { OverlayScaleKey } from "./overlay-types";
import { ensureOverlayPositions } from "./overlay-utils";

const FALLBACK_POINT = { x: 0, y: 0 };

export type FixedGroupKey =
  | "textBuffPanel"
  | "panelAttrGroup"
  | "shieldDetailGroup"
  | "buffCoverageGroup";

/** Panels with a fixed key in `overlayPositions` / `overlaySizes`. */
const FIXED_GROUPS: Record<
  FixedGroupKey,
  { scaleKey: OverlayScaleKey; label: MessageKey }
> = {
  textBuffPanel: {
    scaleKey: "textBuffPanelScale",
    label: "gameOverlay.group.textBuff",
  },
  panelAttrGroup: {
    scaleKey: "panelAttrGroupScale",
    label: "skillMonitor.overlay.panelAttrGroupTag",
  },
  shieldDetailGroup: {
    scaleKey: "shieldDetailGroupScale",
    label: "gameOverlay.group.shieldDetail",
  },
  buffCoverageGroup: {
    scaleKey: "buffCoverageGroupScale",
    label: "gameOverlay.group.buffCoverage",
  },
};

export function fixedGroupTarget(key: FixedGroupKey): HudLayoutTarget {
  const { scaleKey, label } = FIXED_GROUPS[key];
  return {
    id: `game:${key}`,
    layer: "game",
    get label() {
      return t(label);
    },
    get position() {
      return getGroupPosition(key);
    },
    get size() {
      return scaleSize(getGroupScale(scaleKey));
    },
    move: (position) => setGroupPosition(key, position),
    resize: (value) => setGroupScale(scaleKey, value),
    reset: () => resetGroupLayout(key, scaleKey),
  };
}

export function skillCdRegionTarget(regionId: string): HudLayoutTarget {
  const region = () => skillCdRegions().find((r) => r.id === regionId);
  return {
    id: `game:skillCd:${regionId}`,
    layer: "game",
    get exists() {
      return region() !== undefined;
    },
    get label() {
      const regions = skillCdRegions();
      const group = t("gameOverlay.group.skillCd");
      if (regions.length <= 1) return group;
      const index = regions.findIndex((r) => r.id === regionId);
      const name =
        regions[index]?.name.trim() ||
        t("skillMonitor.defaults.skillCdRegionName", { index: index + 1 });
      return `${group} · ${name}`;
    },
    get position() {
      return region()?.position ?? FALLBACK_POINT;
    },
    get size() {
      return scaleSize(region()?.scale ?? 1);
    },
    move: (position) => setSkillCdRegionPosition(regionId, position),
    resize: (value) => setSkillCdRegionScale(regionId, value),
    reset: () => resetSkillCdRegionLayout(regionId),
  };
}

export function customPanelGroupTarget(groupId: string): HudLayoutTarget {
  const group = () => customPanelGroups().find((g) => g.id === groupId);
  return {
    id: `game:customPanel:${groupId}`,
    layer: "game",
    get exists() {
      return group() !== undefined;
    },
    get label() {
      const groups = customPanelGroups();
      const index = groups.findIndex((g) => g.id === groupId);
      return (
        groups[index]?.name.trim() ||
        t("skillMonitor.defaults.customPanelGroupName", { index: index + 1 })
      );
    },
    get position() {
      return group()?.position ?? FALLBACK_POINT;
    },
    get size() {
      return scaleSize(group()?.scale ?? 1);
    },
    move: (position) => setCustomPanelGroupPosition(groupId, position),
    resize: (value) => setCustomPanelGroupScale(groupId, value),
    reset: () => resetCustomPanelGroupLayout(groupId),
  };
}

export function resourceSectionTarget(sectionKey: string): HudLayoutTarget {
  const section = () => resourceSections().find((s) => s.key === sectionKey);
  return {
    id: `game:resource:${sectionKey}`,
    layer: "game",
    get exists() {
      return section()?.layout.visible === true;
    },
    get label() {
      const name = section()?.label;
      const group = t("gameOverlay.group.resource");
      return name ? `${group} · ${name}` : group;
    },
    get position() {
      return section()?.layout.position ?? FALLBACK_POINT;
    },
    get size() {
      return scaleSize(section()?.layout.scale ?? 1);
    },
    move: (position) => setResourceSectionPosition(sectionKey, position),
    resize: (value) => setResourceSectionScale(sectionKey, value),
    reset: () => resetResourceSectionLayout(sectionKey),
  };
}

export function buffGroupTarget(groupId: string): HudLayoutTarget {
  const group = () => normalizedBuffGroups().find((g) => g.id === groupId);
  return {
    id: `game:buffGroup:${groupId}`,
    layer: "game",
    get exists() {
      return group() !== undefined;
    },
    get label() {
      const groups = normalizedBuffGroups();
      const index = groups.findIndex((g) => g.id === groupId);
      const current = groups[index];
      if (!current)
        return t("skillMonitor.defaults.buffGroupName", { index: 1 });
      const name =
        current.name.trim() ||
        (current.monitorAll
          ? t("skillMonitor.defaults.allBuffGroupName")
          : t("skillMonitor.defaults.buffGroupName", { index: index + 1 }));
      return current.monitorAll
        ? `${name}${t("skillMonitor.buff.group.allSuffix")}`
        : name;
    },
    get position() {
      return group()?.position ?? FALLBACK_POINT;
    },
    get size() {
      return iconSize(group()?.iconSize ?? 44);
    },
    move: (position) => setBuffGroupPosition(groupId, position),
    resize: (value) => setBuffGroupIconSize(groupId, value),
    reset: () => resetBuffGroupLayout(groupId),
  };
}

export function individualAllGroupTarget(): HudLayoutTarget {
  return {
    id: "game:individualAllGroup",
    layer: "game",
    get exists() {
      return individualMonitorAllGroup() !== null;
    },
    get label() {
      const name =
        individualMonitorAllGroup()?.name.trim() ||
        t("skillMonitor.defaults.allBuffGroupName");
      return `${name}${t("skillMonitor.buff.group.allSuffix")}`;
    },
    get position() {
      return individualMonitorAllGroup()?.position ?? FALLBACK_POINT;
    },
    get size() {
      return iconSize(individualMonitorAllGroup()?.iconSize ?? 44);
    },
    move: setIndividualAllGroupPosition,
    resize: setIndividualAllGroupIconSize,
    reset: resetIndividualAllGroupLayout,
  };
}

/**
 * One standalone icon in individual mode. Unplaced icons line up in a grid by
 * their place in the current icon list.
 */
export function iconBuffTarget(
  icon: { baseId: number } | { categoryKey: BuffCategoryKey },
): HudLayoutTarget {
  if ("categoryKey" in icon) {
    const { categoryKey } = icon;
    return {
      id: `game:category:${categoryKey}`,
      layer: "game",
      get label() {
        return getBuffCategoryLabel(categoryKey);
      },
      get position() {
        const index = individualModeIconBuffs().findIndex(
          (buff) => buff.categoryKey === categoryKey,
        );
        return getCategoryIconPosition(categoryKey, Math.max(0, index));
      },
      get size() {
        return iconSize(getCategoryIconSize(categoryKey));
      },
      move: (position) => setCategoryIconPosition(categoryKey, position),
      resize: (value) => setCategoryIconSize(categoryKey, value),
      reset: () => resetIconLayout({ categoryKey }),
    };
  }
  const { baseId } = icon;
  return {
    id: `game:buff:${baseId}`,
    layer: "game",
    get label() {
      return resolveBuffDisplayName(baseId, buffAliases());
    },
    get position() {
      return getIconBuffPosition(baseId);
    },
    get size() {
      return iconSize(getIconBuffSize(baseId));
    },
    move: (position) => setIconBuffPosition(baseId, position),
    resize: (value) => setIconBuffSize(baseId, value),
    reset: () => resetIconLayout({ baseId }),
  };
}

/**
 * Stores where each individual-mode icon is shown now, for icons that still
 * follow the default grid (it is laid out by which buffs are up, so it has no
 * stored place), so that moving the whole layout takes them along. In edit
 * mode the list includes the placeholders, so this is what the user sees.
 */
export function pinUnplacedIcons(): void {
  const positions = getOverlayPositions();
  const iconPins: Record<number, Point> = {};
  const categoryPins: Partial<Record<BuffCategoryKey, Point>> = {};
  individualModeIconBuffs().forEach((buff, index) => {
    if (buff.categoryKey) {
      if (positions.categoryIconPositions?.[buff.categoryKey]) return;
      categoryPins[buff.categoryKey] = getCategoryIconPosition(
        buff.categoryKey,
        index,
      );
    } else if (!positions.iconBuffPositions[buff.baseId]) {
      iconPins[buff.baseId] = getIconBuffPosition(buff.baseId);
    }
  });
  if (
    Object.keys(iconPins).length === 0 &&
    Object.keys(categoryPins).length === 0
  ) {
    return;
  }
  updateActiveProfile((profile) => {
    const current = ensureOverlayPositions(profile);
    return {
      ...profile,
      overlayPositions: {
        ...current,
        iconBuffPositions: { ...current.iconBuffPositions, ...iconPins },
        categoryIconPositions: {
          ...(current.categoryIconPositions ?? {}),
          ...categoryPins,
        },
      },
    };
  });
}
