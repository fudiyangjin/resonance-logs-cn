/**
 * @file Rectangle math shared by the HUD editor and the HUD window fit.
 *
 * All rectangles are in canvas coordinates: CSS px from the top-left
 * corner of the monitor the HUD lives on. Pure functions only, so they can be
 * unit tested without a DOM.
 */

export type Point = { x: number; y: number };

export type Rect = { left: number; top: number; width: number; height: number };

export function rectRight(rect: Rect): number {
  return rect.left + rect.width;
}

export function rectBottom(rect: Rect): number {
  return rect.top + rect.height;
}

export function translateRect(rect: Rect, dx: number, dy: number): Rect {
  return { ...rect, left: rect.left + dx, top: rect.top + dy };
}

export function unionRects(rects: readonly Rect[]): Rect | null {
  if (rects.length === 0) return null;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const rect of rects) {
    left = Math.min(left, rect.left);
    top = Math.min(top, rect.top);
    right = Math.max(right, rectRight(rect));
    bottom = Math.max(bottom, rectBottom(rect));
  }
  return { left, top, width: right - left, height: bottom - top };
}

export function intersectRects(a: Rect, b: Rect): Rect | null {
  const left = Math.max(a.left, b.left);
  const top = Math.max(a.top, b.top);
  const right = Math.min(rectRight(a), rectRight(b));
  const bottom = Math.min(rectBottom(a), rectBottom(b));
  if (right <= left || bottom <= top) return null;
  return { left, top, width: right - left, height: bottom - top };
}

/** How much of a dragged panel's top-left corner stays on the monitor. */
export const PANEL_GRIP = 48;

/**
 * The top-left corner of a panel's box, where its edit tag sits. Dragging
 * keeps only this on the monitor, so a long panel can hang off the right or
 * bottom edge and still be grabbed.
 */
export function panelGrip(rect: Rect, size = PANEL_GRIP): Rect {
  return {
    left: rect.left,
    top: rect.top,
    width: Math.min(rect.width, size),
    height: Math.min(rect.height, size),
  };
}

/**
 * The shift that puts `rect` fully inside `area`. A rect larger than the area
 * keeps its top-left corner inside instead.
 */
export function shiftIntoArea(rect: Rect, area: Rect): Point {
  return {
    x: shiftAxis(rect.left, rect.width, area.left, area.width),
    y: shiftAxis(rect.top, rect.height, area.top, area.height),
  };
}

function shiftAxis(
  start: number,
  size: number,
  areaStart: number,
  areaSize: number,
): number {
  const maxStart = areaStart + Math.max(0, areaSize - size);
  if (start < areaStart) return areaStart - start;
  if (start > maxStart) return maxStart - start;
  return 0;
}

/** True when less than `minVisible` px of the rect shows inside the area on either axis. */
export function isMostlyOutside(
  rect: Rect,
  area: Rect,
  minVisible = 24,
): boolean {
  const visible = intersectRects(rect, area);
  if (!visible) return true;
  return (
    visible.width < Math.min(minVisible, rect.width) ||
    visible.height < Math.min(minVisible, rect.height)
  );
}

/**
 * Scale factor for dragging a panel's resize corner by (dx, dy): the corner
 * follows the pointer's projection onto the panel diagonal, so the handle stays
 * under the cursor however wide or tall the panel is.
 */
export function resizeRatio(start: Rect, dx: number, dy: number): number {
  const w = Math.max(1, start.width);
  const h = Math.max(1, start.height);
  return Math.max(0.05, 1 + (dx * w + dy * h) / (w * w + h * h));
}

export function clampValue(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function roundPoint(point: Point): Point {
  return { x: Math.round(point.x), y: Math.round(point.y) };
}

export function samePoint(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

/**
 * `content` grown by `margin` on every side and cut to `area`, on whole px.
 * Null when none of it is inside `area`, so the result never lies outside.
 */
export function fitBounds(
  content: Rect,
  margin: number,
  area: Rect,
): Rect | null {
  const grown = {
    left: content.left - margin,
    top: content.top - margin,
    width: content.width + margin * 2,
    height: content.height + margin * 2,
  };
  const inside = intersectRects(grown, area);
  if (!inside) return null;
  const left = Math.floor(inside.left);
  const top = Math.floor(inside.top);
  return {
    left,
    top,
    width: Math.max(1, Math.ceil(rectRight(inside)) - left),
    height: Math.max(1, Math.ceil(rectBottom(inside)) - top),
  };
}

/** Whether `rect` reaches outside `bounds`. */
export function exceedsBounds(rect: Rect, bounds: Rect): boolean {
  return (
    rect.left < bounds.left ||
    rect.top < bounds.top ||
    rectRight(rect) > rectRight(bounds) ||
    rectBottom(rect) > rectBottom(bounds)
  );
}

export function sameRect(a: Rect, b: Rect): boolean {
  return (
    a.left === b.left &&
    a.top === b.top &&
    a.width === b.width &&
    a.height === b.height
  );
}
