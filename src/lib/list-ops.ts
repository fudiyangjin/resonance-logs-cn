/**
 * @file Ordered-list edits shared by every settings list: de-duplication
 * and moving one member a step up or down.
 */

export type MoveDirection = "up" | "down";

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
 * Swaps the first member matching `match` with its neighbour in
 * `direction`; `list` itself at either end or when nothing matches.
 */
export function moveWhere<T>(
  list: readonly T[],
  match: (item: T) => boolean,
  direction: MoveDirection,
): T[] {
  const index = list.findIndex(match);
  const target = direction === "up" ? index - 1 : index + 1;
  if (index === -1 || target < 0 || target >= list.length) return list as T[];
  const next = [...list];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
}

/** `moveWhere` for a list of plain values such as ids. */
export function moveItem<T>(
  list: readonly T[],
  item: T,
  direction: MoveDirection,
): T[] {
  return moveWhere(list, (value) => value === item, direction);
}
