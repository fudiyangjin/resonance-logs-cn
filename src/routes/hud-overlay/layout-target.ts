/**
 * @file One movable HUD panel, as the editor and the window fit see it.
 *
 * Each domain declares its panels once as targets; the panel component, the
 * editor (drag, resize, snapping, keyboard, reset) and the HUD window fit all
 * work through this shape instead of per-panel getters, setters and if-chains.
 * Reads are getters over the settings stores, so they stay reactive.
 */
import type { HudDomain } from "$lib/hud-domain";
import {
  ICON_SIZE_MAX,
  ICON_SIZE_MIN,
  SCALE_MAX,
  SCALE_MIN,
  roundScale,
} from "$lib/hud-layout/transform";
import type { Point } from "./hud-geometry";

/** `scale` multiplies the panel; `px` is an icon size in pixels. */
export type HudLayoutSize = {
  kind: "scale" | "px";
  value: number;
  min: number;
  max: number;
};

export type HudLayoutTarget = {
  /** Unique across all layers, stable for the panel's lifetime. */
  readonly id: string;
  readonly layer: HudDomain;
  readonly label: string;
  /** Canvas position of the panel's anchor corner. */
  readonly position: Point;
  /** Null for panels that can only be moved. */
  readonly size: HudLayoutSize | null;
  /** `bottom`: `position.y` is the bottom edge and the panel grows upward. */
  readonly anchor?: "top" | "bottom";
  /**
   * False once the item behind a list-based panel is gone (deleted, or not in
   * the current profile), so the window no longer makes room for it. Fixed
   * panels leave it out.
   */
  readonly exists?: boolean;
  /**
   * The panel sits on something the game draws (its team panel): its
   * position follows from the game window, and moving it only fine-tunes
   * that. Arranging panels and bringing them back on screen leave it alone.
   */
  readonly attached?: boolean;
  /**
   * An attached panel's distance (canvas px) from its place on the game's UI:
   * zero while it sits there. `reset()` puts it back.
   */
  readonly offset?: Point;
  move(position: Point): void;
  resize(value: number): void;
  /** Back to this panel's default position and size. */
  reset(): void;
};

/** An attached panel moved off its place on the game's UI. */
export function isDetached(
  target: Pick<HudLayoutTarget, "attached" | "offset">,
): boolean {
  const offset = target.offset;
  return (
    target.attached === true && !!offset && (offset.x !== 0 || offset.y !== 0)
  );
}

export function scaleSize(value: number): HudLayoutSize {
  return { kind: "scale", value, min: SCALE_MIN, max: SCALE_MAX };
}

export function iconSize(value: number): HudLayoutSize {
  return { kind: "px", value, min: ICON_SIZE_MIN, max: ICON_SIZE_MAX };
}

/** Scale values keep two decimals, pixel sizes are whole. */
export function roundLayoutSize(kind: HudLayoutSize["kind"], value: number) {
  return kind === "px" ? Math.round(value) : roundScale(value);
}
