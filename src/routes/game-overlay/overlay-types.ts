import type { BarMotion } from "$lib/bar-motion";
import type { TextRowData } from "$lib/hud-text-row";
import type { PanelAttrConfig } from "$lib/settings-store";
import type { BuffCategoryKey } from "$lib/config/buff-name-table";
import type {
  HudAlertState,
  HudTemporalValue,
} from "$lib/hud-temporal.svelte.js";

export type OverlayScaleKey =
  | "resourceGroupScale"
  | "textBuffPanelScale"
  | "panelAttrGroupScale"
  | "customPanelGroupScale"
  | "shieldDetailGroupScale"
  | "buffCoverageGroupScale";

export type SkillDisplay = {
  isActive: boolean;
  percent: number;
  text: string;
  usable: boolean;
  chargesAvailable?: number;
  maxCharges?: number;
  /** Recharge bar of a multi-charge skill, independent of the clock. */
  rechargeMotion?: BarMotion;
};

export type BuffAlertState = HudAlertState;

export type IconBuffDisplay = {
  baseId: number;
  name: string;
  /** Fully-resolved image src (player override first, else game sprite). */
  iconSrc: string;
  /** Game sprite src, present when `iconSrc` is a player override; used as
   * the `onerror` fallback if the override file fails to load. */
  fallbackSrc?: string;
  text: string;
  layer: number;
  layoutKey?: string;
  categoryKey?: BuffCategoryKey;
  isPlaceholder?: boolean;
  /** Shown but off, e.g. a most-urgent composite's missing member. */
  inactive?: boolean;
  alert?: BuffAlertState | undefined;
  temporal?: HudTemporalValue | undefined;
};

export type TextBuffRowDisplay = TextRowData;

export type TextBuffDisplay = TextBuffRowDisplay;

export type PanelAreaDisplayRow = {
  key: string;
  attr: PanelAttrConfig;
};

export type CustomPanelDisplayRow = TextBuffRowDisplay;
