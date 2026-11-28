/**
 * @file "Reset positions" layout: lays the shown panels out in rows, in the
 * order given, so none of them overlap.
 */
import type { Point, Rect } from "../hud-geometry";

export type ArrangeItem = { id: string; width: number; height: number };

export const ARRANGE_GAP = 16;
export const ARRANGE_START = 40;

/** Top-left corner of each item, row by row, wrapping at the area's right edge. */
export function arrangeInRows(
  items: readonly ArrangeItem[],
  area: Rect,
  gap = ARRANGE_GAP,
  start = ARRANGE_START,
): Map<string, Point> {
  const positions = new Map<string, Point>();
  const left = area.left + start;
  const right = area.left + area.width - start;
  let x = left;
  let y = area.top + start;
  let rowHeight = 0;
  for (const item of items) {
    if (x > left && x + item.width > right) {
      x = left;
      y += rowHeight + gap;
      rowHeight = 0;
    }
    positions.set(item.id, { x, y });
    x += item.width + gap;
    rowHeight = Math.max(rowHeight, item.height);
  }
  return positions;
}
