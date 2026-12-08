/**
 * @file Sizes of an icon Buff cell (`IconBuffCell`), shared with the grids
 * that reserve room for cells not shown yet.
 *
 * A cell stacks the name, the icon and the remaining time with a 2 px gap.
 * Name and time use `line-height: 1`, so each takes exactly its font size.
 */

export const ICON_BUFF_NAME_FONT_SIZE = 10;
export const ICON_BUFF_CELL_GAP = 2;
/** Room beside the icon: a cell is this much wider than its icon. */
export const ICON_BUFF_CELL_PADDING = 8;

export function iconBuffTimeFontSize(iconSize: number): number {
  return Math.max(10, Math.round(iconSize * 0.26));
}

export function iconBuffCellWidth(iconSize: number): number {
  return iconSize + ICON_BUFF_CELL_PADDING;
}

/** Height of a cell whose name and time are both filled in. */
export function iconBuffCellHeight(
  iconSize: number,
  show: { showName: boolean; showTime: boolean },
): number {
  let height = iconSize;
  if (show.showName) height += ICON_BUFF_NAME_FONT_SIZE + ICON_BUFF_CELL_GAP;
  if (show.showTime) {
    height += iconBuffTimeFontSize(iconSize) + ICON_BUFF_CELL_GAP;
  }
  return height;
}
