/**
 * @file Places imported members into ordered lists.
 *
 * An item carries its index in the source list (its rank). Items are applied
 * one by one in any order; placing each new member before the first member
 * with a higher rank rebuilds the source's relative order, while members the
 * target already had (no rank) keep their places ahead of the new ones.
 */
export class OrderBook {
  readonly #ranks = new Map<string, Map<unknown, number>>();

  /** `list` with `id` in it. A member already present keeps its place. */
  place<T>(
    listId: string,
    list: readonly T[],
    id: T,
    rank: number | null,
  ): T[] {
    if (list.includes(id)) return [...list];
    if (rank === null) return [...list, id];
    let ranks = this.#ranks.get(listId);
    if (!ranks) {
      ranks = new Map();
      this.#ranks.set(listId, ranks);
    }
    ranks.set(id, rank);
    let at = list.length;
    for (let index = 0; index < list.length; index += 1) {
      const other = ranks.get(list[index]);
      if (other !== undefined && other > rank) {
        at = index;
        break;
      }
    }
    return [...list.slice(0, at), id, ...list.slice(at)];
  }

  /** `place` when `member`, removal otherwise. */
  set<T>(
    listId: string,
    list: readonly T[] | undefined,
    id: T,
    member: boolean,
    rank: number | null,
  ): T[] {
    const current = list ?? [];
    if (!member) return current.filter((item) => item !== id);
    return this.place(listId, current, id, rank);
  }

  /** `place` for records keyed by `keyOf`, e.g. groups by id. */
  placeBy<T>(
    listId: string,
    list: readonly T[],
    item: T,
    keyOf: (value: T) => string,
    rank: number | null,
  ): T[] {
    const key = keyOf(item);
    const index = list.findIndex((value) => keyOf(value) === key);
    if (index !== -1) {
      return list.map((value, at) => (at === index ? item : value));
    }
    const keys = this.place(listId, list.map(keyOf), key, rank);
    const byKey = new Map(list.map((value) => [keyOf(value), value]));
    byKey.set(key, item);
    return keys.map((value) => byKey.get(value)!);
  }
}
