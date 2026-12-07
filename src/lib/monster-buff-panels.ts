import type {
  CustomPanelStyle,
  MonsterMonitorConfig,
  Point,
} from "./settings-store";

export const DEFAULT_MONSTER_BUFF_PANEL = "default";
export type MonsterBuffScope = "global" | "self";
export type MonsterBuffEntry = { buffId: number; scope: MonsterBuffScope };
export type MonsterBuffPanel = {
  id: string;
  name: string;
  position: Point;
  scale: number;
  style: CustomPanelStyle;
  entries: MonsterBuffEntry[];
};

export function initialBuffPanelPosition(index: number): Point {
  return { x: 40 + index * 24, y: 40 + index * 40 };
}

export function createMonsterBuffPanel(
  style: CustomPanelStyle,
  index = 0,
  id = DEFAULT_MONSTER_BUFF_PANEL,
  name = "",
): MonsterBuffPanel {
  return {
    id,
    name,
    style: { ...style },
    position: initialBuffPanelPosition(index),
    scale: 1,
    entries: [],
  };
}

type LegacyBuffSettings = Pick<
  MonsterMonitorConfig,
  "overlayPositions" | "overlaySizes" | "panelStyle"
> & {
  monsterBuffPanels?: MonsterBuffPanel[];
  monitoredBuffIds?: number[];
  selfAppliedBuffIds?: number[];
};

/** Run before extracting the mirror or pruning its alerts and voice bindings. */
export function migrateMonsterBuffPanels<T extends LegacyBuffSettings>(
  profile: T,
  fallbackStyle: CustomPanelStyle,
): Omit<T, "monitoredBuffIds" | "selfAppliedBuffIds"> & {
  monsterBuffPanels: MonsterBuffPanel[];
} {
  const { monitoredBuffIds, selfAppliedBuffIds, ...rest } = profile;
  const groups = profile.monsterBuffPanels;
  const hasConfiguredPanels = groups?.some(
    (p) => p.id !== DEFAULT_MONSTER_BUFF_PANEL || p.entries.length > 0,
  );
  const panel = createMonsterBuffPanel(profile.panelStyle ?? fallbackStyle);
  panel.position = profile.overlayPositions?.monsterBuffPanel ?? panel.position;
  panel.scale = profile.overlaySizes?.monsterBuffPanelScale ?? 1;
  // A store applying today's default shape to an old mirror may have already
  // supplied an empty panel. Old fields, when present, identify that mirror.
  if (
    !groups?.length ||
    (!hasConfiguredPanels && (monitoredBuffIds || selfAppliedBuffIds))
  ) {
    const self = new Set(selfAppliedBuffIds);
    // The old HUD used the first occurrence for ordering and the self list for scope.
    for (const buffId of new Set([...(monitoredBuffIds ?? []), ...self])) {
      panel.entries.push({
        buffId,
        scope: self.has(buffId) ? "self" : "global",
      });
    }
    return { ...rest, monsterBuffPanels: [panel] };
  }
  return {
    ...rest,
    monsterBuffPanels: groups.some((p) => p.id === DEFAULT_MONSTER_BUFF_PANEL)
      ? groups
      : [panel, ...groups],
  };
}

export function indexMonsterBuffs(panels: readonly MonsterBuffPanel[]) {
  const members = new Map<
    number,
    { panel: MonsterBuffPanel; scope: MonsterBuffScope }
  >();
  for (const panel of panels) {
    for (const entry of panel.entries)
      members.set(entry.buffId, { panel, scope: entry.scope });
  }
  return members;
}

/** One immutable edit keeps the member's source and panel assignment atomic. */
export function setMonsterBuffEntry(
  panels: MonsterBuffPanel[],
  buffId: number,
  panelId: string,
  scope: MonsterBuffScope | null,
): MonsterBuffPanel[] {
  if (!panels.some((p) => p.id === panelId)) return panels;
  return panels.map((panel) => {
    const existing = panel.entries.find((entry) => entry.buffId === buffId);
    if (panel.id === panelId && scope) {
      if (existing?.scope === scope) return panel;
      const entry = { buffId, scope };
      return {
        ...panel,
        entries: existing
          ? panel.entries.map((e) => (e === existing ? entry : e))
          : [...panel.entries, entry],
      };
    }
    return existing
      ? { ...panel, entries: panel.entries.filter((e) => e.buffId !== buffId) }
      : panel;
  });
}

export function removeMonsterBuffPanel(
  panels: MonsterBuffPanel[],
  id: string,
): MonsterBuffPanel[] {
  const removed = panels.find((p) => p.id === id);
  if (!removed || id === DEFAULT_MONSTER_BUFF_PANEL) return panels;
  return panels
    .filter((p) => p.id !== id)
    .map((p) =>
      p.id === DEFAULT_MONSTER_BUFF_PANEL
        ? { ...p, entries: [...p.entries, ...removed.entries] }
        : p,
    );
}
