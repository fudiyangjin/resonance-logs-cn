/**
 * @file HUD text rows (name on the left, value on the right, bar behind) as
 * every text panel draws them: the row data, which panels draw them, and the
 * row-layout fields of their style (row width, bar height, icon, bar track).
 *
 * Every layout field means "as before" when missing: the width follows the
 * content within the panel's range, the bar is as tall as the text, no icon,
 * and the light track the rows always had.
 *
 * A leaf module (type-only imports) so the settings store can use it.
 */
import type { BarMotion } from "./bar-motion";
import type { HudPanelKey } from "./hud-color-schemes";
import type { HudAlertState, HudTemporalValue } from "./hud-temporal.svelte";

/** An image for a HUD row; `fallbackSrc` is tried when `src` fails to load
 * (a player's icon file that is gone falls back to the game's). */
export type HudIcon = { src: string; fallbackSrc?: string | undefined };

export type TextRowData = {
  key: string;
  label: string;
  valueText: string;
  metaText?: string | undefined;
  progressPercent: number;
  showProgress: boolean;
  isPlaceholder?: boolean | undefined;
  /** Shown but off: an always-shown state row whose buff is currently off,
   * or a most-urgent composite's missing member. */
  inactive?: boolean | undefined;
  alert?: HudAlertState | undefined;
  temporal?: HudTemporalValue | undefined;
  /** Drawn in front of the bar when the panel shows icons. */
  icon?: HudIcon | undefined;
};

/** How a row's bar moves: built from its countdown, never from the clock,
 * so the bar animates on its own and restarts only when the countdown
 * changes. */
export function textRowMotion(row: TextRowData): BarMotion {
  return row.temporal
    ? {
        kind: "countdown",
        deadlineMs: row.temporal.deadlineMs,
        spanMs: row.temporal.durationMs,
      }
    : { kind: "static", scale: row.progressPercent / 100 };
}

/** The bar track behind a row's fill. */
export type TextRowTrack = {
  trackColor: string;
  trackOpacity: number;
};

/** A text panel's row layout; a missing field keeps the built-in layout. */
export type TextRowLayout = {
  /** Fixed row width in px; missing: follows the content. */
  rowWidth?: number | undefined;
  /** Bar height in px; missing: as tall as the text. */
  rowHeight?: number | undefined;
  /** Icon in front of each bar (panels with icons only). */
  showIcon?: boolean | undefined;
};

export type TextRowPanelSpec = {
  /** The width while none is set: following the content within a range,
   * or a fixed default (the battle roster's HP column). */
  autoWidth: readonly [min: number, max: number] | number;
  /** Its rows can carry an icon. */
  icons: boolean;
};

/** Every panel drawn with text rows. */
export const TEXT_ROW_PANELS = {
  customGroup: { autoWidth: [260, 360], icons: true },
  textBuff: { autoWidth: [260, 360], icons: true },
  monsterBuff: { autoWidth: [260, 360], icons: true },
  entityDuration: { autoWidth: [200, 360], icons: true },
  bossDbm: { autoWidth: [200, 360], icons: false },
  monsterSkill: { autoWidth: [160, 360], icons: false },
  hate: { autoWidth: [240, 320], icons: false },
  hp: { autoWidth: [240, 320], icons: false },
  stun: { autoWidth: [240, 320], icons: false },
  roster: { autoWidth: 240, icons: false },
} as const satisfies Partial<Record<HudPanelKey, TextRowPanelSpec>>;

export type TextRowPanel = keyof typeof TEXT_ROW_PANELS;

export function isTextRowPanel(panel: string): panel is TextRowPanel {
  return Object.hasOwn(TEXT_ROW_PANELS, panel);
}

/** Panels that draw a bar track: the text-row panels. */
export function hasBarTrack(panel: HudPanelKey): boolean {
  return isTextRowPanel(panel);
}

/** Bounds of a stored width / bar height; what a slider offers depends on
 * the font size (`textRowSizes`). */
export const ROW_WIDTH_MIN = 100;
export const ROW_WIDTH_MAX = 600;
export const ROW_HEIGHT_MIN = 16;
export const ROW_HEIGHT_MAX = 64;
/** How much taller than its text a bar can be made. */
const ROW_HEIGHT_EXTRA = 24;
/** The name–value gap the text panels used to default to. */
const DEFAULT_COLUMN_GAP = 12;
/** A name–value gap this large was the way to widen a panel before panels
 * had a width (`adoptRowWidthFromGap`). */
const LEGACY_WIDENING_GAP = 100;

export const DEFAULT_TEXT_ROW_TRACK: Readonly<TextRowTrack> = {
  trackColor: "#ffffff",
  trackOpacity: 0.16,
};

/** The height a row has when its bar is as tall as its text. */
export function autoRowHeight(fontSize: number): number {
  return Math.max(20, Math.ceil(fontSize * 1.2) + 4);
}

/** The bar height drawn: as set, but never lower than the text. */
export function textRowHeight(style: {
  fontSize: number;
  rowHeight?: number | undefined;
}): number {
  const auto = autoRowHeight(style.fontSize);
  return Math.max(style.rowHeight ?? auto, auto);
}

type SizedStyle = {
  fontSize: number;
  showIcon?: boolean | undefined;
} & Pick<TextRowLayout, "rowWidth" | "rowHeight">;

export type TextRowSizes = {
  /** Bar height drawn. */
  height: number;
  /** What the bar-height slider offers; its left end is automatic. */
  heightRange: readonly [min: number, max: number];
  /** Fixed width drawn; `null` while it follows the content. */
  width: number | null;
  /** What the width slider offers: never so narrow the value is lost. */
  widthRange: readonly [min: number, max: number];
  /** The width while none is set (`TextRowPanelSpec.autoWidth`). */
  autoWidth: TextRowPanelSpec["autoWidth"];
};

/**
 * The sizes `panel` draws with and the ranges its sliders offer, the one
 * rule both the HUD and the settings page follow, so every slider position
 * changes what is drawn: the bar never gets lower than its text, nor the
 * row narrower than an icon, the value and a few characters of the name.
 */
export function textRowSizes(
  panel: TextRowPanel,
  style: SizedStyle,
): TextRowSizes {
  const auto = autoRowHeight(style.fontSize);
  const height = textRowHeight(style);
  const icon = rowIconsOn(panel, style) ? height + 4 : 0;
  const minWidth = Math.min(
    ROW_WIDTH_MAX,
    Math.max(ROW_WIDTH_MIN, Math.ceil(style.fontSize * 8 + 12) + icon),
  );
  const autoWidth = TEXT_ROW_PANELS[panel].autoWidth;
  const setWidth =
    style.rowWidth ?? (typeof autoWidth === "number" ? autoWidth : undefined);
  return {
    height,
    heightRange: [auto, Math.min(ROW_HEIGHT_MAX, auto + ROW_HEIGHT_EXTRA)],
    width: setWidth === undefined ? null : Math.max(setWidth, minWidth),
    widthRange: [minWidth, ROW_WIDTH_MAX],
    autoWidth,
  };
}

/** A panel whose width follows the content and whose name–value gap was
 * large enough to widen it: the fixed width it was drawn at (its widest
 * automatic width) and a plain gap again, so this happens once. */
export function adoptRowWidthFromGap<
  T extends { columnGap: number } & TextRowLayout,
>(style: T, panel: TextRowPanel): T {
  const autoWidth = TEXT_ROW_PANELS[panel].autoWidth;
  if (
    typeof autoWidth === "number" ||
    style.rowWidth !== undefined ||
    !(style.columnGap >= LEGACY_WIDENING_GAP)
  ) {
    return style;
  }
  return { ...style, rowWidth: autoWidth[1], columnGap: DEFAULT_COLUMN_GAP };
}

/** True when `panel` draws an icon in front of each row. */
export function rowIconsOn(
  panel: HudPanelKey,
  style: { showIcon?: boolean | undefined },
): boolean {
  return isTextRowPanel(panel) && TEXT_ROW_PANELS[panel].icons
    ? style.showIcon === true
    : false;
}

/** CSS color of the track: its color at its opacity. */
export function textRowTrackCss(track: TextRowTrack): string {
  const percent = Math.round(track.trackOpacity * 100);
  return `color-mix(in srgb, ${track.trackColor} ${percent}%, transparent)`;
}

export function ensureTextRowTrack(
  style: Partial<TextRowTrack> | null | undefined,
): TextRowTrack {
  const color = style?.trackColor;
  const opacity = Number(style?.trackOpacity);
  return {
    trackColor:
      typeof color === "string" && color.trim()
        ? color
        : DEFAULT_TEXT_ROW_TRACK.trackColor,
    trackOpacity: Number.isFinite(opacity)
      ? Math.max(0, Math.min(1, opacity))
      : DEFAULT_TEXT_ROW_TRACK.trackOpacity,
  };
}

/** The layout fields `style` sets, clamped; invalid ones are dropped. */
export function ensureTextRowLayout(
  style: Partial<TextRowLayout> | null | undefined,
): TextRowLayout {
  const result: TextRowLayout = {};
  const rowWidth = clampSize(style?.rowWidth, ROW_WIDTH_MIN, ROW_WIDTH_MAX);
  if (rowWidth !== undefined) result.rowWidth = rowWidth;
  const rowHeight = clampSize(style?.rowHeight, ROW_HEIGHT_MIN, ROW_HEIGHT_MAX);
  if (rowHeight !== undefined) result.rowHeight = rowHeight;
  if (style?.showIcon === true) result.showIcon = true;
  return result;
}

function clampSize(value: unknown, min: number, max: number) {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  return Math.max(min, Math.min(max, Math.round(value)));
}

/** Legacy data can include a width. Live styles share typography, row
 * height and icon visibility, with the panel's width in its loadout. */
export type RowStyleValues = {
  fontSize: number;
  gap: number;
} & TextRowLayout;

/** A named style several text panels follow; global, never exported (a
 * shared panel carries the values it draws with instead). */
export type RowStyle = RowStyleValues & { id: string; name: string };

/** A panel style that may follow a shared row style. */
export type RowStyleRef = { rowStyleId?: string | undefined };

export const ROW_STYLE_FIELDS = [
  "fontSize",
  "gap",
  "rowHeight",
  "showIcon",
] as const satisfies readonly (keyof RowStyleValues)[];

const OPTIONAL_LAYOUT_FIELDS = ["rowHeight", "showIcon"] as const;

/** The text panels' default sizes, for a stored style missing one. */
const DEFAULT_ROW_STYLE_SIZES = { fontSize: 14, gap: 6 };

/** The shared fields of `style`. */
export function rowStyleValues(style: RowStyleValues): RowStyleValues {
  const layout = ensureTextRowLayout(style);
  delete layout.rowWidth;
  return {
    fontSize: style.fontSize,
    gap: style.gap,
    ...layout,
  };
}

export function ensureRowStyleRef(
  style: Partial<RowStyleRef> | null | undefined,
): RowStyleRef {
  const id = style?.rowStyleId;
  return typeof id === "string" && id ? { rowStyleId: id } : {};
}

/** The stored library, cleaned: unique non-empty ids, clamped sizes. */
export function ensureRowStyles(list: unknown): RowStyle[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const result: RowStyle[] = [];
  for (const raw of list as Partial<RowStyle>[]) {
    if (!raw || typeof raw !== "object") continue;
    const { id, name } = raw;
    if (typeof id !== "string" || !id || seen.has(id)) continue;
    seen.add(id);
    result.push({
      id,
      name:
        typeof name === "string" && name.trim()
          ? name.trim()
          : `#${result.length + 1}`,
      fontSize:
        clampSize(raw.fontSize, 10, 28) ?? DEFAULT_ROW_STYLE_SIZES.fontSize,
      gap: clampSize(raw.gap, 0, 24) ?? DEFAULT_ROW_STYLE_SIZES.gap,
      ...ensureTextRowLayout(raw),
    });
  }
  return result;
}

export function findRowStyle(
  styles: readonly RowStyle[],
  id: string | undefined,
): RowStyle | undefined {
  return id ? styles.find((style) => style.id === id) : undefined;
}

/** Before loadout layouts, a followed style also owned the panel width.
 * An automatic width on that style hid any fixed width on the panel. */
export function legacyRowWidth(
  style: RowStyleRef & Pick<TextRowLayout, "rowWidth">,
  styles: readonly RowStyle[],
): number | undefined {
  return (findRowStyle(styles, style.rowStyleId) ?? style).rowWidth;
}

/** What a panel draws with: the shared style's fields over its own
 * while it follows one that exists, its own otherwise. */
export function followRowStyle<T extends RowStyleValues & RowStyleRef>(
  style: T,
  styles: readonly RowStyle[],
): T {
  const shared = findRowStyle(styles, style.rowStyleId);
  if (!shared) return style;
  const next: T = { ...style, ...rowStyleValues(shared) };
  for (const field of OPTIONAL_LAYOUT_FIELDS) {
    if (shared[field] === undefined) delete (next as TextRowLayout)[field];
  }
  return next;
}

/** `style` on its own again, keeping the look it had: what it followed
 * becomes its own values. */
export function detachRowStyle<T extends RowStyleValues & RowStyleRef>(
  style: T,
  styles: readonly RowStyle[],
): T {
  const next = { ...followRowStyle(style, styles) };
  delete next.rowStyleId;
  return next;
}

/** The patch that makes a panel drawn with `shown` keep that look on its
 * own: every shared field (a missing one cleared), no reference. */
export function ownRowStylePatch(
  shown: RowStyleValues,
): RowStyleValues & RowStyleRef {
  return {
    fontSize: shown.fontSize,
    gap: shown.gap,
    rowHeight: shown.rowHeight,
    showIcon: shown.showIcon,
    rowStyleId: undefined,
  };
}

/** `patch` split into the fields a shared style owns and the rest. */
export function splitRowStylePatch<P extends object>(
  patch: P,
): { shared: Partial<RowStyleValues>; own: Partial<P> } {
  const shared: Partial<Record<string, unknown>> = {};
  const own: Partial<Record<string, unknown>> = {};
  for (const [key, value] of Object.entries(patch)) {
    if ((ROW_STYLE_FIELDS as readonly string[]).includes(key)) {
      shared[key] = value;
    } else {
      own[key] = value;
    }
  }
  return {
    shared: shared as Partial<RowStyleValues>,
    own: own as Partial<P>,
  };
}
