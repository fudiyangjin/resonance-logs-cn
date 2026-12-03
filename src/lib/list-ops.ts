/**
 * @file Ordered-list edits shared by every settings list: de-duplication
 * and moving one member to another position (a step up or down is
 * `index ± 1`, a drag is any index).
 */

/** `items` without repeats, first occurrence kept. */
export function unique<T>(items: Iterable<T>): T[] {
  return Array.from(new Set(items));
}

/** `list` with `item` added at the end, or removed when present. */
export function toggle<T>(list: readonly T[], item: T): T[] {
  return list.includes(item)
    ? list.filter((value) => value !== item)
    : [...list, item];
}

/**
 * Moves the first member matching `match` to index `to`; `list` itself
 * when nothing matches, `to` is out of range or already its place.
 */
export function moveWhere<T>(
  list: readonly T[],
  match: (item: T) => boolean,
  to: number,
): T[] {
  const from = list.findIndex(match);
  if (from === -1 || to === from || to < 0 || to >= list.length) {
    return list as T[];
  }
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** `moveWhere` for a list of plain values such as ids. */
export function moveItem<T>(list: readonly T[], item: T, to: number): T[] {
  return moveWhere(list, (value) => value === item, to);
}
