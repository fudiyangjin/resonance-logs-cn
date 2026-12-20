import type {
  CustomPanelGroup,
  InlineBuffEntry,
  SkillMonitorProfile,
} from "$lib/settings-store";
import {
  ensureCustomPanelStyle,
  normalizeCustomPanelGroupKind,
} from "$lib/skill-monitor-normalize";

const DEFAULT_CUSTOM_PANEL_GROUP_POSITION = { x: 700, y: 280 };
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

export function ensureInlineBuffEntries(
  profile: SkillMonitorProfile,
): InlineBuffEntry[] {
  return ensureCustomPanelEntries(profile.inlineBuffEntries);
}

export function canShowCounterRings(
  group: Pick<CustomPanelGroup, "kind" | "entries">,
): boolean {
  return (
    group.kind === "manual" &&
    group.entries.every((entry) => entry.sourceType === "counter")
  );
}

export function ensureCustomPanelGroups(
  profile: SkillMonitorProfile,
): CustomPanelGroup[] {
  const groups = profile.customPanelGroups ?? [];
  const legacyPosition =
    profile.overlayPositions?.customPanelGroup ??
    DEFAULT_CUSTOM_PANEL_GROUP_POSITION;
  const legacyScale = clampDecimal(
    profile.overlaySizes?.customPanelGroupScale ??
      DEFAULT_CUSTOM_PANEL_GROUP_SCALE,
    0.5,
    2.5,
  );
  const fallbackStyle = ensureCustomPanelStyle({
    customPanelStyle: profile.customPanelStyle,
  });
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
        position: group.position ?? {
          x: legacyPosition.x + index * 40,
          y: legacyPosition.y + index * 40,
        },
        scale: clampDecimal(
          group.scale ?? (index === 0 ? legacyScale : 1),
          0.5,
          2.5,
        ),
        style: ensureCustomPanelStyle({
          customPanelStyle: group.style ?? fallbackStyle,
        }),
      };
    });
  }

  const legacyEntries = ensureInlineBuffEntries(profile);
  if (legacyEntries.length === 0) return [];
  return [
    {
      id: "custom_panel_group_1",
      name: "",
      kind: "manual",
      appearance: "text",
      entries: legacyEntries,
      hideZeroCounters: false,
      position: legacyPosition,
      scale: legacyScale,
      style: fallbackStyle,
    },
  ];
}

function clampDecimal(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
