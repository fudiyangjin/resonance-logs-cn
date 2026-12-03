import { t } from "./i18n/index.svelte";

export const HEADER_LAYOUT_COMPONENT_IDS = [
  "timer",
  "sceneName",
  "trainingDummyStatus",
  "totalDamage",
  "totalDps",
  "bossHealth",
  "navigationTabs",
  "controlButtons",
] as const;

export type HeaderLayoutComponentId =
  (typeof HEADER_LAYOUT_COMPONENT_IDS)[number];
export type HeaderLayoutZone = "start" | "end";

export interface HeaderLayoutRow {
  id: string;
  zones: Record<HeaderLayoutZone, HeaderLayoutComponentId[]>;
}

export interface HeaderCustomLayout {
  rows: HeaderLayoutRow[];
  rowGap: number;
  itemGap: number;
}

export const HEADER_LAYOUT_COMPONENT_LABELS: Record<
  HeaderLayoutComponentId,
  string
> = {
  get timer() {
    return t("live.headerLayout.component.timer");
  },
  get sceneName() {
    return t("live.headerLayout.component.sceneName");
  },
  get trainingDummyStatus() {
    return t("live.headerLayout.component.trainingDummyStatus");
  },
  get totalDamage() {
    return t("live.headerLayout.component.totalDamage");
  },
  get totalDps() {
    return t("live.headerLayout.component.totalDps");
  },
  get bossHealth() {
    return t("live.headerLayout.component.bossHealth");
  },
  get navigationTabs() {
    return t("live.headerLayout.component.navigationTabs");
  },
  get controlButtons() {
    return t("live.headerLayout.component.controlButtons");
  },
};

export const HEADER_LAYOUT_ZONE_LABELS: Record<HeaderLayoutZone, string> = {
  get start() {
    return t("live.headerLayout.zone.start");
  },
  get end() {
    return t("live.headerLayout.zone.end");
  },
};

export const HEADER_LAYOUT_ZONE_IDS: HeaderLayoutZone[] = ["start", "end"];

const VALID_COMPONENT_IDS = new Set<string>(HEADER_LAYOUT_COMPONENT_IDS);

function createZones(
  zones: Partial<Record<HeaderLayoutZone, HeaderLayoutComponentId[]>> = {},
): Record<HeaderLayoutZone, HeaderLayoutComponentId[]> {
  return {
    start: [...(zones.start ?? [])],
    end: [...(zones.end ?? [])],
  };
}

/** The default look's two rows; also where the old classic layout moved. */
export const DEFAULT_HEADER_CUSTOM_LAYOUT: HeaderCustomLayout = {
  rowGap: 0,
  itemGap: 11,
  rows: [
    {
      id: "primary",
      zones: createZones({
        start: ["timer", "sceneName"],
        end: [
          "trainingDummyStatus",
          "totalDps",
          "totalDamage",
          "controlButtons",
        ],
      }),
    },
    {
      id: "secondary",
      zones: createZones({
        start: ["bossHealth"],
        end: ["navigationTabs"],
      }),
    },
  ],
};

/** Components shown or hidden by a single header setting. */
export const HEADER_COMPONENT_VISIBILITY_KEYS = {
  timer: "showTimer",
  sceneName: "showSceneName",
  totalDamage: "showTotalDamage",
  totalDps: "showTotalDps",
  bossHealth: "showBossHealth",
  navigationTabs: "showNavigationTabs",
} as const satisfies Partial<Record<HeaderLayoutComponentId, string>>;

export type HeaderVisibilityComponentId =
  keyof typeof HEADER_COMPONENT_VISIBILITY_KEYS;

export function hasHeaderVisibilityKey(
  componentId: HeaderLayoutComponentId,
): componentId is HeaderVisibilityComponentId {
  return componentId in HEADER_COMPONENT_VISIBILITY_KEYS;
}

export function cloneHeaderCustomLayout(
  layout: HeaderCustomLayout = DEFAULT_HEADER_CUSTOM_LAYOUT,
): HeaderCustomLayout {
  const normalizedLayout = normalizeHeaderLayout(layout);
  return {
    rowGap: normalizedLayout.rowGap,
    itemGap: normalizedLayout.itemGap,
    rows: normalizedLayout.rows.map((row) => ({
      id: row.id,
      zones: createZones(row.zones),
    })),
  };
}

function isHeaderLayoutComponentId(
  componentId: unknown,
): componentId is HeaderLayoutComponentId {
  return (
    typeof componentId === "string" && VALID_COMPONENT_IDS.has(componentId)
  );
}

function normalizeGap(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.min(32, value))
    : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function getSourceZones(
  row: Record<string, unknown>,
): Record<HeaderLayoutZone, unknown[]> {
  const zones = row["zones"];
  if (isRecord(zones)) {
    return {
      start: Array.isArray(zones["start"]) ? zones["start"] : [],
      end: Array.isArray(zones["end"]) ? zones["end"] : [],
    };
  }

  return { start: [], end: [] };
}

export function normalizeHeaderLayout(
  layout: Partial<HeaderCustomLayout> | null | undefined,
  allowedComponents: HeaderLayoutComponentId[] = [
    ...HEADER_LAYOUT_COMPONENT_IDS,
  ],
): HeaderCustomLayout {
  const source = layout ?? DEFAULT_HEADER_CUSTOM_LAYOUT;
  const allowedSet = new Set(allowedComponents);
  const usedComponents = new Set<HeaderLayoutComponentId>();
  const sourceRows =
    isRecord(source) && Array.isArray(source["rows"])
      ? source["rows"]
      : DEFAULT_HEADER_CUSTOM_LAYOUT.rows;

  // Row ids key the editor's rows, so a missing or repeated one is renamed.
  const usedRowIds = new Set<string>();
  const rows = sourceRows
    .map((row, index): HeaderLayoutRow => {
      const sourceRow: Record<string, unknown> = isRecord(row) ? row : {};
      const sourceZones = getSourceZones(sourceRow);
      const zones = createZones();

      for (const zoneId of HEADER_LAYOUT_ZONE_IDS) {
        zones[zoneId] = sourceZones[zoneId].filter(
          (componentId): componentId is HeaderLayoutComponentId => {
            if (!isHeaderLayoutComponentId(componentId)) return false;
            if (!allowedSet.has(componentId)) return false;
            if (usedComponents.has(componentId)) return false;
            usedComponents.add(componentId);
            return true;
          },
        );
      }

      const sourceId = sourceRow["id"];
      const id =
        typeof sourceId === "string" && sourceId && !usedRowIds.has(sourceId)
          ? sourceId
          : freeRowId(usedRowIds, index + 1);
      usedRowIds.add(id);
      return { id, zones };
    })
    .filter((row) =>
      HEADER_LAYOUT_ZONE_IDS.some((zoneId) => row.zones[zoneId].length > 0),
    );

  const missingComponents = allowedComponents.filter(
    (componentId) => !usedComponents.has(componentId),
  );
  if (missingComponents.length > 0) {
    if (rows.length > 0) {
      rows[rows.length - 1]!.zones.start.push(...missingComponents);
    } else {
      rows.push({
        id: freeRowId(usedRowIds, 1),
        zones: createZones({ start: missingComponents }),
      });
    }
  }

  return {
    rowGap: normalizeGap(
      isRecord(source) ? source.rowGap : undefined,
      DEFAULT_HEADER_CUSTOM_LAYOUT.rowGap,
    ),
    itemGap: normalizeGap(
      isRecord(source) ? source.itemGap : undefined,
      DEFAULT_HEADER_CUSTOM_LAYOUT.itemGap,
    ),
    rows,
  };
}

function freeRowId(used: ReadonlySet<string>, start: number): string {
  let n = start;
  while (used.has(`row-${n}`)) n++;
  return `row-${n}`;
}

/**
 * Where a component can go: before the component at `index` of a row's
 * zone (`index` counts the moved component too, so its own place and the
 * place after it leave it where it is), or alone into a new row at
 * `row`, the gap above row `row` (`rows.length` is below the last).
 */
export type HeaderLayoutSlot =
  | { kind: "insert"; row: number; zone: HeaderLayoutZone; index: number }
  | { kind: "newRow"; row: number; zone: HeaderLayoutZone };

export type HeaderLayoutStep = "left" | "right" | "up" | "down";

export type HeaderComponentPosition = {
  row: number;
  zone: HeaderLayoutZone;
  index: number;
};

export function findHeaderComponent(
  layout: HeaderCustomLayout,
  componentId: HeaderLayoutComponentId,
): HeaderComponentPosition | null {
  for (const [row, { zones }] of layout.rows.entries()) {
    for (const zone of HEADER_LAYOUT_ZONE_IDS) {
      const index = zones[zone].indexOf(componentId);
      if (index !== -1) return { row, zone, index };
    }
  }
  return null;
}

/** Moves a component to `slot`; a row left empty disappears. */
export function moveHeaderComponent(
  layout: HeaderCustomLayout,
  componentId: HeaderLayoutComponentId,
  slot: HeaderLayoutSlot,
): HeaderCustomLayout {
  const next = cloneHeaderCustomLayout(layout);
  const from = findHeaderComponent(next, componentId);
  if (!from) return next;
  const source = next.rows[from.row]!.zones[from.zone];

  if (slot.kind === "insert") {
    const target = next.rows[slot.row]?.zones[slot.zone];
    if (!target) return next;
    let index = Math.max(0, Math.min(slot.index, target.length));
    if (target === source && from.index < index) index--;
    source.splice(from.index, 1);
    target.splice(index, 0, componentId);
  } else {
    source.splice(from.index, 1);
    next.rows.splice(Math.max(0, Math.min(slot.row, next.rows.length)), 0, {
      id: freeRowId(new Set(next.rows.map((row) => row.id)), 1),
      zones: createZones({ [slot.zone]: [componentId] }),
    });
  }
  // Rows are removed only now, so the slot's row numbers stayed valid.
  return normalizeHeaderLayout(next);
}

/** True when moving the component to `slot` would leave the layout as is. */
export function isHeaderSlotNoop(
  layout: HeaderCustomLayout,
  componentId: HeaderLayoutComponentId,
  slot: HeaderLayoutSlot,
): boolean {
  const { rows } = normalizeHeaderLayout(layout);
  const at = findHeaderComponent({ ...layout, rows }, componentId);
  if (!at) return true;
  if (slot.kind === "insert") {
    return (
      slot.row === at.row &&
      slot.zone === at.zone &&
      (slot.index === at.index || slot.index === at.index + 1)
    );
  }
  const { start, end } = rows[at.row]!.zones;
  return (
    start.length + end.length === 1 &&
    slot.zone === at.zone &&
    (slot.row === at.row || slot.row === at.row + 1)
  );
}

/** Moves row `from` into the gap above row `gap` (`rows.length`: last). */
export function moveHeaderRow(
  layout: HeaderCustomLayout,
  from: number,
  gap: number,
): HeaderCustomLayout {
  const next = cloneHeaderCustomLayout(layout);
  const row = next.rows[from];
  if (!row) return next;
  const to = Math.max(0, Math.min(gap, next.rows.length));
  next.rows.splice(from, 1);
  next.rows.splice(to > from ? to - 1 : to, 0, row);
  return next;
}

/**
 * One keyboard step: left/right walks the row's start zone then its end
 * zone; up/down goes to the next row's same zone, or into a new row past
 * the first or last row. Null when the component cannot move that way.
 */
export function stepHeaderComponent(
  layout: HeaderCustomLayout,
  componentId: HeaderLayoutComponentId,
  step: HeaderLayoutStep,
): HeaderLayoutSlot | null {
  const { rows } = normalizeHeaderLayout(layout);
  const at = findHeaderComponent({ ...layout, rows }, componentId);
  if (!at) return null;
  const { start, end } = rows[at.row]!.zones;
  const zoneLength = rows[at.row]!.zones[at.zone].length;

  switch (step) {
    case "left":
      if (at.index > 0) return { kind: "insert", ...at, index: at.index - 1 };
      return at.zone === "end"
        ? { kind: "insert", row: at.row, zone: "start", index: start.length }
        : null;
    case "right":
      if (at.index < zoneLength - 1)
        return { kind: "insert", ...at, index: at.index + 2 };
      return at.zone === "start"
        ? { kind: "insert", row: at.row, zone: "end", index: 0 }
        : null;
    case "up":
    case "down": {
      const row = at.row + (step === "up" ? -1 : 1);
      const target = rows[row];
      if (target) {
        const index = Math.min(at.index, target.zones[at.zone].length);
        return { kind: "insert", row, zone: at.zone, index };
      }
      if (start.length + end.length === 1) return null;
      return {
        kind: "newRow",
        row: step === "up" ? 0 : rows.length,
        zone: at.zone,
      };
    }
  }
}

/** The header sizes `headerScale` scales (fonts, buttons, tabs). */
export type HeaderMetricsSource = {
  headerScale?: number;
  timerLabelFontSize: number;
  timerFontSize: number;
  activeTimerFontSize: number;
  sceneNameFontSize: number;
  controlButtonSize: number;
  controlButtonPadding: number;
  totalDamageLabelFontSize: number;
  totalDamageValueFontSize: number;
  totalDpsLabelFontSize: number;
  totalDpsValueFontSize: number;
  bossHealthLabelFontSize: number;
  bossHealthNameFontSize: number;
  bossHealthValueFontSize: number;
  bossHealthPercentFontSize: number;
  navTabFontSize: number;
  navTabPaddingX: number;
  navTabPaddingY: number;
};

export type HeaderMetrics = Omit<HeaderMetricsSource, "headerScale">;

export const HEADER_SCALE_MIN = 50;
export const HEADER_SCALE_MAX = 200;

export function clampHeaderScale(value: unknown): number {
  const scale = Number(value);
  if (!Number.isFinite(scale)) return 100;
  return Math.min(
    HEADER_SCALE_MAX,
    Math.max(HEADER_SCALE_MIN, Math.round(scale)),
  );
}

/**
 * Header sizes at the chosen overall scale, rounded to half pixels. Window
 * and header padding and the layout gaps are not scaled.
 */
export function resolveHeaderMetrics(
  source: HeaderMetricsSource,
): HeaderMetrics {
  const factor = clampHeaderScale(source.headerScale ?? 100) / 100;
  const scaled = (value: number) => Math.round(value * factor * 2) / 2;
  return {
    timerLabelFontSize: scaled(source.timerLabelFontSize),
    timerFontSize: scaled(source.timerFontSize),
    activeTimerFontSize: scaled(source.activeTimerFontSize),
    sceneNameFontSize: scaled(source.sceneNameFontSize),
    controlButtonSize: scaled(source.controlButtonSize),
    controlButtonPadding: scaled(source.controlButtonPadding),
    totalDamageLabelFontSize: scaled(source.totalDamageLabelFontSize),
    totalDamageValueFontSize: scaled(source.totalDamageValueFontSize),
    totalDpsLabelFontSize: scaled(source.totalDpsLabelFontSize),
    totalDpsValueFontSize: scaled(source.totalDpsValueFontSize),
    bossHealthLabelFontSize: scaled(source.bossHealthLabelFontSize),
    bossHealthNameFontSize: scaled(source.bossHealthNameFontSize),
    bossHealthValueFontSize: scaled(source.bossHealthValueFontSize),
    bossHealthPercentFontSize: scaled(source.bossHealthPercentFontSize),
    navTabFontSize: scaled(source.navTabFontSize),
    navTabPaddingX: scaled(source.navTabPaddingX),
    navTabPaddingY: scaled(source.navTabPaddingY),
  };
}
