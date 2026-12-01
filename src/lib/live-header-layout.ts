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

export type HeaderLayoutMode = "classic" | "custom";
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

export const DEFAULT_HEADER_CUSTOM_LAYOUT: HeaderCustomLayout = {
  rowGap: 0,
  itemGap: 12,
  rows: [
    {
      id: "primary",
      zones: createZones({
        start: ["timer", "sceneName", "trainingDummyStatus"],
        end: ["controlButtons"],
      }),
    },
    {
      id: "stats",
      zones: createZones({
        start: ["totalDamage", "totalDps"],
        end: ["navigationTabs"],
      }),
    },
    {
      id: "boss",
      zones: createZones({
        start: ["bossHealth"],
      }),
    },
  ],
};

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

      return {
        id:
          typeof sourceRow["id"] === "string" && sourceRow["id"]
            ? sourceRow["id"]
            : `row-${index + 1}`,
        zones,
      };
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
        id: "unassigned",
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
