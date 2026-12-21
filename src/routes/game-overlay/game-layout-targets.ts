/** Rendering and editing share targets keyed by stable panel ids. */
import {
  getBuffCategoryLabel,
  resolveBuffDisplayName,
  type BuffCategoryKey,
} from "$lib/config/buff-name-table";
import {
  clearPanel,
  localLayout,
  panelStorageKey,
  patchPanel,
  readPanel,
} from "$lib/hud-layout/layouts.svelte";
import {
  DEFAULT_ICON_SIZE,
  ICON_SIZE_MAX,
  ICON_SIZE_MIN,
  SCALE_MAX,
  SCALE_MIN,
} from "$lib/hud-layout/transform";
import { t, type MessageKey } from "$lib/i18n/index.svelte";
import { defaultBuffGroupPosition } from "$lib/skill-monitor-normalize";
import { clampValue, type Point } from "../hud-overlay/hud-geometry";
import {
  iconSize,
  scaleSize,
  type HudLayoutTarget,
} from "../hud-overlay/layout-target";
import { DEFAULT_OVERLAY_POSITIONS } from "./overlay-constants";
import {
  individualModeIconBuffs,
  individualMonitorAllGroup,
  normalizedBuffGroups,
} from "./overlay-display.svelte";
import {
  defaultGroupPosition,
  defaultIconPosition,
} from "./overlay-layout.svelte";
import {
  activeProfile,
  buffAliases,
  customPanelGroups,
  monitoredBuffCategories,
  monitoredBuffIds,
  resourceSections,
  skillCdRegions,
} from "./overlay-profile.svelte";

const FIXED_GROUPS = {
  textBuffPanel: "gameOverlay.group.textBuff",
  panelAttrGroup: "skillMonitor.overlay.panelAttrGroupTag",
  shieldDetailGroup: "gameOverlay.group.shieldDetail",
  buffCoverageGroup: "gameOverlay.group.buffCoverage",
  // Virtual parent of all sections that still follow the resource stack.
  resourceGroup: "gameOverlay.group.resource",
} as const satisfies Record<string, MessageKey>;

export type FixedGroupKey = keyof typeof FIXED_GROUPS;

// Targets can outlive a loadout switch, including one between two loadouts
// referencing the same skill profile. Resolve the owner on every access.
function gameTarget(
  id: string,
  label: () => string,
  fallback: (id: string) => Point = defaultGroupPosition,
  kind: "scale" | "px" = "scale",
): HudLayoutTarget {
  return {
    id,
    layer: "game",
    get label() {
      return label();
    },
    get position() {
      return readPanel(id).position ?? fallback(id);
    },
    get size() {
      const layout = readPanel(id);
      return kind === "px"
        ? iconSize(layout.iconSize ?? DEFAULT_ICON_SIZE)
        : scaleSize(
            layout.scale ??
              (id.startsWith("game:resource:")
                ? (readPanel("game:resourceGroup").scale ?? 1)
                : 1),
          );
    },
    move: (position) => patchPanel(id, { position }),
    resize: (value) =>
      patchPanel(
        id,
        kind === "px"
          ? {
              iconSize: clampValue(
                Math.round(value),
                ICON_SIZE_MIN,
                ICON_SIZE_MAX,
              ),
            }
          : { scale: clampValue(value, SCALE_MIN, SCALE_MAX) },
      ),
    reset: () => clearPanel(id),
  };
}

export function fixedGroupTarget(key: FixedGroupKey): HudLayoutTarget {
  return gameTarget(
    `game:${key}`,
    () => t(FIXED_GROUPS[key]),
    () => DEFAULT_OVERLAY_POSITIONS[key],
  );
}

export function skillCdRegionTarget(regionId: string): HudLayoutTarget {
  return gameTarget(`game:skillCd:${regionId}`, () => {
    const regions = skillCdRegions();
    const group = t("gameOverlay.group.skillCd");
    if (regions.length <= 1) return group;
    const index = regions.findIndex((r) => r.id === regionId);
    const name =
      regions[index]?.name.trim() ||
      t("skillMonitor.defaults.skillCdRegionName", { index: index + 1 });
    return `${group} · ${name}`;
  });
}

export function customPanelGroupTarget(groupId: string): HudLayoutTarget {
  return gameTarget(`game:customPanel:${groupId}`, () => {
    const groups = customPanelGroups();
    const index = groups.findIndex((g) => g.id === groupId);
    return (
      groups[index]?.name.trim() ||
      t("skillMonitor.defaults.customPanelGroupName", { index: index + 1 })
    );
  });
}

export function resourceSectionTarget(sectionKey: string): HudLayoutTarget {
  return gameTarget(`game:resource:${sectionKey}`, () => {
    const name = resourceSections().find(
      (section) => section.key === sectionKey,
    )?.label;
    const group = t("gameOverlay.group.resource");
    return name ? `${group} · ${name}` : group;
  });
}

export function buffGroupTarget(groupId: string): HudLayoutTarget {
  return gameTarget(
    `game:buffGroup:${groupId}`,
    () => {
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
    defaultGroupPosition,
    "px",
  );
}

export function individualAllGroupTarget(): HudLayoutTarget {
  return gameTarget(
    "game:individualAllGroup",
    () => {
      const name =
        individualMonitorAllGroup()?.name.trim() ||
        t("skillMonitor.defaults.allBuffGroupName");
      return `${name}${t("skillMonitor.buff.group.allSuffix")}`;
    },
    () => defaultBuffGroupPosition(0),
    "px",
  );
}

export function iconBuffTarget(
  icon: { baseId: number } | { categoryKey: BuffCategoryKey },
): HudLayoutTarget {
  if ("categoryKey" in icon) {
    const { categoryKey } = icon;
    return gameTarget(
      `game:category:${categoryKey}`,
      () => getBuffCategoryLabel(categoryKey),
      defaultIconPosition,
      "px",
    );
  }
  const { baseId } = icon;
  return gameTarget(
    `game:buff:${baseId}`,
    () => resolveBuffDisplayName(baseId, buffAliases()),
    defaultIconPosition,
    "px",
  );
}

/** All configured panels, including temporarily hidden and empty ones. */
export function gameLayoutTargets(): HudLayoutTarget[] {
  if (!activeProfile()) return [];
  const targets = [
    ...(Object.keys(FIXED_GROUPS) as FixedGroupKey[]).map(fixedGroupTarget),
    ...skillCdRegions().map((region) => skillCdRegionTarget(region.id)),
    ...customPanelGroups().map((group) => customPanelGroupTarget(group.id)),
    ...resourceSections().map((section) => resourceSectionTarget(section.key)),
    ...normalizedBuffGroups().map((group) => buffGroupTarget(group.id)),
  ];
  if (individualMonitorAllGroup()) targets.push(individualAllGroupTarget());

  // Edit-mode placeholders also exist when the layer is unmounted. The editor
  // snapshots their grid positions before committing any of the moves.
  const icons = new Map<string, HudLayoutTarget>();
  for (const { baseId, categoryKey } of individualModeIconBuffs()) {
    const target = iconBuffTarget(categoryKey ? { categoryKey } : { baseId });
    icons.set(target.id, target);
  }
  // A previously positioned individual icon can be hidden by grouped mode.
  // Moving directly to a second display only records a local placement.
  const { placements } = localLayout();
  function includePlaced(target: HudLayoutTarget) {
    if (icons.has(target.id)) return;
    if (readPanel(target.id).position || placements[panelStorageKey(target.id)])
      icons.set(target.id, target);
  }
  for (const baseId of monitoredBuffIds())
    includePlaced(iconBuffTarget({ baseId }));
  for (const categoryKey of monitoredBuffCategories())
    includePlaced(iconBuffTarget({ categoryKey }));
  return [...targets, ...icons.values()];
}
