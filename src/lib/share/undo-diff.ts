/** Inverse changes to persisted settings. Array members are addressed by identity
 * so importing or removing a neighbouring monitor does not invalidate undo. */
import { canonical } from "./plan";

type Key = string | number;
type Member = { by: string; key: Key };
export type Path = (string | Member)[];
export type Change = {
  path: Path;
  before?: unknown;
  after?: unknown;
  index?: number;
  orderBy?: string;
  point?: boolean;
  emptyContainer?: boolean;
};

const object = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);
const equal = (a: unknown, b: unknown) =>
  a === b || canonical(a) === canonical(b);
function keyOf(value: unknown, by: string): unknown {
  return by ? (object(value) ? value[by] : undefined) : value;
}

function identity(a: unknown[], b: unknown[]): string | undefined {
  return ["", "id", "ruleId", "buffId", "skillId", "key", "attrId"].find((by) =>
    [a, b].every((list) => {
      const keys = list.map((v) => keyOf(v, by));
      return (
        keys.every((k) => typeof k === "string" || typeof k === "number") &&
        new Set(keys).size === keys.length
      );
    }),
  );
}

/** One resource override mixes shared visibility and loadout geometry.
 * Keep its fields independent even on the first or last edit. */
export function resourceContainer(path: Path) {
  return path[1] === "resourceSectionLayouts" && path.length <= 3;
}

export function differences(
  before: unknown,
  after: unknown,
  path: Path = [],
  out: Change[] = [],
): Change[] {
  if (before === after) return out;
  // Optional profile tables can be absent in older profiles. Record their
  // members independently so another import can safely use the same table.
  if (
    before === undefined &&
    (path.length === 2 || resourceContainer(path)) &&
    (Array.isArray(after) || object(after))
  ) {
    const empty = Array.isArray(after) ? [] : {};
    out.push({ path, after: empty, emptyContainer: true });
    return differences(empty, after, path, out);
  }
  if (after === undefined && object(before) && resourceContainer(path)) {
    differences(before, {}, path, out);
    out.push({ path, before: {}, emptyContainer: true });
    return out;
  }
  if (Array.isArray(before) && Array.isArray(after)) {
    const by = identity(before, after);
    if (by !== undefined) {
      const a = new Map(before.map((v, i) => [keyOf(v, by) as Key, i]));
      const b = new Map(after.map((v, i) => [keyOf(v, by) as Key, i]));
      // Undo walks backwards. Restore removed members in their original order.
      for (const [key, index] of [...a].reverse()) {
        const next = b.get(key);
        const member = [...path, { by, key }];
        if (next === undefined)
          out.push({ path: member, before: before[index], index });
        else differences(before[index], after[next], member, out);
      }
      for (const [key, index] of b) {
        if (!a.has(key))
          out.push({ path: [...path, { by, key }], after: after[index] });
      }
      const prev = [...a.keys()].filter((k) => b.has(k));
      const next = [...b.keys()].filter((k) => a.has(k));
      if (!equal(prev, next))
        out.push({ path, before: prev, after: next, orderBy: by });
      return out;
    }
  } else if (object(before) && object(after)) {
    // Damage layouts store x, y and scale together. A drag changes the point;
    // resizing the same panel remains an independent operation.
    const point = [before, after].every(
      (v) => typeof v["x"] === "number" && typeof v["y"] === "number",
    );
    if (point && (before["x"] !== after["x"] || before["y"] !== after["y"]))
      out.push({
        path,
        point: true,
        before: { x: before["x"], y: before["y"] },
        after: { x: after["x"], y: after["y"] },
      });
    for (const key of new Set([
      ...Object.keys(before),
      ...Object.keys(after),
    ])) {
      if (point && (key === "x" || key === "y")) continue;
      differences(before[key], after[key], [...path, key], out);
    }
    return out;
  }
  if (!equal(before, after)) out.push({ path, before, after });
  return out;
}

function at(value: unknown, part: Path[number]): unknown {
  if (typeof part === "string")
    return object(value) && Object.hasOwn(value, part)
      ? value[part]
      : undefined;
  return Array.isArray(value)
    ? value.find((v) => keyOf(v, part.by) === part.key)
    : undefined;
}

/** Apply a checked inverse to the caller's private copy. */
export function reverseChange(
  root: unknown,
  change: Change,
  allowChangedMember = false,
): boolean {
  const { path, before, after, orderBy } = change;
  const part = path.at(-1);
  if (part === undefined) return false;
  const parent = path.slice(0, -1).reduce<unknown>(at, root);
  const current = at(parent, part);
  if (change.emptyContainer && !equal(current, after)) return true;
  if (change.point) {
    if (!object(current) || !equal({ x: current["x"], y: current["y"] }, after))
      return false;
    Object.assign(current, before);
    return true;
  }
  if (orderBy !== undefined) {
    if (
      !Array.isArray(current) ||
      !Array.isArray(before) ||
      !Array.isArray(after)
    )
      return false;
    const wanted = new Set(after);
    const common = current.filter((v) => wanted.has(keyOf(v, orderBy)));
    if (
      !equal(
        common.map((v) => keyOf(v, orderBy)),
        after,
      )
    )
      return false;
    const members = new Map(common.map((v) => [keyOf(v, orderBy), v]));
    let i = 0;
    current.forEach((v, index) => {
      if (wanted.has(keyOf(v, orderBy)))
        current[index] = members.get(before[i++]);
    });
    return true;
  }
  if (!equal(current, after)) {
    if (
      !allowChangedMember ||
      typeof part === "string" ||
      before !== undefined ||
      current === undefined
    )
      return false;
    const layoutFields = ["position", "scale", "layout", "iconSize"];
    if (
      !differences(after, current).every(
        (d) =>
          layoutFields.includes(String(d.path[0])) ||
          (d.path[0] === "style" && d.path[1] === "rowWidth"),
      )
    )
      return false;
  }
  if (typeof part === "string") {
    if (!object(parent)) return false;
    if (before === undefined) delete parent[part];
    else
      Object.defineProperty(parent, part, {
        value: structuredClone(before),
        configurable: true,
        writable: true,
        enumerable: true,
      });
  } else {
    if (!Array.isArray(parent)) return false;
    const index = parent.findIndex((v) => keyOf(v, part.by) === part.key);
    if (before === undefined) {
      if (index >= 0) parent.splice(index, 1);
    } else if (index < 0)
      parent.splice(change.index ?? parent.length, 0, structuredClone(before));
    else parent[index] = structuredClone(before);
  }
  return true;
}
