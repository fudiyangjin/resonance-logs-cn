import type {
  CustomPanelContent,
  SkillProfileContent,
} from "./profile-content";
import type {
  CustomPanelGroup,
  InlineBuffEntry,
  SkillMonitorProfile,
} from "$lib/settings-store";
import {
  ensureCustomPanelStyle,
  normalizeCustomPanelGroupKind,
} from "$lib/skill-monitor-normalize";

export function initialCustomPanelPosition(
  index: number,
  base = { x: 700, y: 280 },
) {
  return { x: base.x + index * 40, y: base.y + index * 40 };
}
const DEFAULT_CUSTOM_PANEL_GROUP_SCALE = 1;

export function ensureCustomPanelEntries(
  entries: InlineBuffEntry[] | undefined,
): InlineBuffEntry[] {
  return (entries ?? []).map((entry, idx) => ({
    id: entry.id ?? `inline_${idx + 1}`,
    sourceType: entry.sourceType ?? "buff",
    sourceId: entry.sourceId,
    ...(entry.counterSlotId !== undefined
      ? { counterSlotId: entry.counterSlotId }
      : {}),
    ...(entry.sourceType === "counter" && entry.hideWhenZero === true
      ? { hideWhenZero: true }
      : {}),
    label:
      entry.sourceType === "counter"
        ? (entry.label ?? `#${entry.sourceId}`)
        : (entry.label ?? ""),
    // Legacy `stacks_timer` was never rendered differently from `timer`.
    format: entry.format === "active" ? "active" : "timer",
  }));
}

export function canShowCounterRings(
  group: Pick<CustomPanelContent, "kind" | "entries">,
): boolean {
  return (
    group.kind === "manual" &&
    group.entries.every((entry) => entry.sourceType === "counter")
  );
}

type PanelSource = Pick<
  SkillProfileContent,
  "customPanelGroups" | "inlineBuffEntries" | "customPanelStyle"
>;

/** Build fresh content for the editor and HUD. Only the interchange
 * format keeps embedded widths, including those on old inline entries. */
function groupsOf(
  profile: PanelSource,
  portable: boolean,
): Omit<CustomPanelGroup, "position" | "scale">[] {
  function styleOf(group?: CustomPanelContent) {
    const style = ensureCustomPanelStyle({
      customPanelStyle: group?.style ?? profile.customPanelStyle,
    });
    if (!portable) delete style.rowWidth;
    return style;
  }
  const groups = profile.customPanelGroups ?? [];
  if (groups.length > 0) {
    return groups.map((group, index) => {
      const kind = normalizeCustomPanelGroupKind(group.kind);
      const entries =
        kind === "manual" ? ensureCustomPanelEntries(group.entries) : [];
      return {
        id: group.id ?? `custom_panel_group_${index + 1}`,
        name: group.name ?? "",
        kind,
        entries,
        appearance:
          group.appearance === "ring" && canShowCounterRings({ kind, entries })
            ? "ring"
            : "text",
        ...(group.hideZeroCounters === true ? { hideZeroCounters: true } : {}),
        style: styleOf(group),
      };
    });
  }

  const legacyEntries = ensureCustomPanelEntries(profile.inlineBuffEntries);
  if (legacyEntries.length === 0) return [];
  return [
    {
      id: "custom_panel_group_1",
      name: "",
      kind: "manual",
      appearance: "text",
      entries: legacyEntries,
      style: styleOf(),
    },
  ];
}

export function ensureCustomPanelContent(
  profile: PanelSource,
): CustomPanelContent[] {
  return groupsOf(profile, false);
}

/** Restore the portable shape only at the migration and export boundaries. */
export function ensureCustomPanelGroups(
  profile: PanelSource & {
    overlayPositions?: SkillMonitorProfile["overlayPositions"];
    overlaySizes?: Partial<SkillMonitorProfile["overlaySizes"]>;
  },
): CustomPanelGroup[] {
  const legacyScale =
    profile.overlaySizes?.customPanelGroupScale ??
    DEFAULT_CUSTOM_PANEL_GROUP_SCALE;
  return groupsOf(profile, true).map((group, index) => {
    const source: Partial<CustomPanelGroup> | undefined =
      profile.customPanelGroups?.[index];
    return {
      ...group,
      position:
        source?.position ??
        initialCustomPanelPosition(
          index,
          profile.overlayPositions?.customPanelGroup,
        ),
      scale: clampDecimal(
        source?.scale ?? (index === 0 ? legacyScale : 1),
        0.5,
        2.5,
      ),
    };
  });
}

function clampDecimal(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
