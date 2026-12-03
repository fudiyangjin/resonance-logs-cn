/**
 * @file Geometry of a vertical drag-to-reorder list, in list coordinates
 * (px from the list's top). Kept free of DOM and runes so it can be tested.
 */

/** Distance from the scroll container's edge where auto-scroll starts. */
const EDGE_ZONE_PX = 40;
/** Auto-scroll speed at the very edge, px per frame. */
const EDGE_MAX_SPEED_PX = 16;

/**
 * Where the dragged row, now spanning `top`..`bottom`, would land: the
 * number of other rows still above it. A row above its place stays above
 * until the dragged row's top passes its middle; a row below moves above
 * once the dragged row's bottom passes its middle. Leading with the edge
 * (not the middle) lets a row reach either end of the list even when it
 * is as tall as, or taller than, the row there. `mids` are the rows'
 * middles as measured when the drag began.
 */
export function dropIndex(
  mids: readonly number[],
  from: number,
  top: number,
  bottom: number,
): number {
  let to = 0;
  for (let index = 0; index < mids.length; index++) {
    if (
      index < from ? mids[index]! < top : index > from && mids[index]! < bottom
    ) {
      to++;
    }
  }
  return to;
}

/**
 * How far a row that is not dragged moves aside: rows between the dragged
 * row's place and its landing place shift by one `slot` (the dragged row's
 * height plus the gap) towards the place it left.
 */
export function rowOffset(
  index: number,
  from: number,
  to: number,
  slot: number,
): number {
  if (from < to && index > from && index <= to) return -slot;
  if (to < from && index >= to && index < from) return slot;
  return 0;
}

/**
 * Auto-scroll step for a pointer at `y` in a container spanning
 * `top`..`bottom` (all client px): negative near the top, positive near
 * the bottom, growing towards the edge; 0 elsewhere.
 */
export function edgeScrollSpeed(
  y: number,
  top: number,
  bottom: number,
): number {
  const zone = Math.min(EDGE_ZONE_PX, (bottom - top) / 2);
  if (zone <= 0) return 0;
  const step = (depth: number) =>
    Math.ceil((Math.min(depth, zone) / zone) * EDGE_MAX_SPEED_PX);
  if (y < top + zone) return -step(top + zone - y);
  if (y > bottom - zone) return step(y - (bottom - zone));
  return 0;
}
