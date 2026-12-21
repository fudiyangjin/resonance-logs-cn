/**
 * @file The item-kind contract and the small helpers kinds share.
 *
 * Kinds are pure: they read and write a `ProfileSet` (a deep copy), never the
 * settings store. `extract` must return data that `apply` turns back into the
 * same profile fields, which `share/roundtrip.test.ts` checks for every kind.
 *
 * Bundles outlive releases (files, the market): once a release shipped a
 * kind, a DTO change an older app would reject bumps its `version` with a
 * `migrate` step, and `share/fixtures` (read by `share/compat.test.ts`) keeps
 * every bundle a release wrote importing.
 */
import * as v from "valibot";
import type { LayoutTransform } from "$lib/hud-layout/transform";
import { t, type MessageKey } from "$lib/i18n/index.svelte";
import { deepCloneSettings } from "$lib/settings-store";
import type {
  MonsterDataContent,
  SkillProfileContent,
} from "$lib/profile-content";
import type { DamageProfileDataContent } from "$lib/skill-damage-settings";
import { withoutMixedPlacement } from "./placement";
import type {
  ApplyCtx,
  Category,
  Domain,
  ItemLabel,
  ItemRef,
  KindId,
  ProfileSet,
} from "./types";

/** Listing an item's keys never requires materializing its portable layout. */
export type ItemMembership = {
  skill: Omit<SkillProfileContent, "id">;
  monster: MonsterDataContent;
  damage: Pick<DamageProfileDataContent, "groups">;
  live: Pick<ProfileSet["live"], "challengeWatch">;
  globals: Pick<ProfileSet["globals"], "composites">;
};

export interface ItemKind<D = unknown> {
  readonly id: KindId;
  /** DTO version; bump with a `migrate` step when `D` changes. */
  readonly version: number;
  readonly domain: Domain;
  readonly category: Category;
  /** Singletons (panel styles, switches, layout) have one item, key `""`. */
  readonly singleton: boolean;
  /**
   * Top-level DTO fields that say where the item sits: its rank in its list,
   * its place and size on screen (which the layout items own). An item the
   * target already has keeps its own (`share/apply.ts`, `OrderBook`), a new
   * one takes the author's, and comparing versions ignores them.
   */
  readonly placement?: readonly string[];
  /**
   * The item moved from the screen it was shared on onto this one: every
   * position and size it carries goes through `t` (`share/unpack.ts`). The
   * same fields `hud-layout/walk.ts` transforms locally, through the same
   * helpers; `share/relayout.test.ts` checks the two agree.
   */
  relayout?(data: D, t: LayoutTransform): D;
  /** Validates a DTO read from a bundle. */
  readonly schema: v.GenericSchema<unknown, D>;
  /** Steps from an older DTO version, keyed by the version they upgrade from. */
  readonly migrate?: Readonly<Record<number, (data: unknown) => unknown>>;
  /** Maps a key an older version wrote onto the key it has now; read once
   * when a bundle is unpacked, so everything after sees the current key. */
  readonly upgradeKey?: (key: string) => string;
  list(set: ItemMembership): string[];
  extract(set: ProfileSet, key: string): D;
  /** Writes the item into `set`, replacing whatever the set held for it. */
  apply(set: ProfileSet, key: string, data: D, ctx: ApplyCtx): void;
  /** Whether `set`, which lists the item, took all of `data`: a kind that can
   * take part of an item says so (a skill past a full grid keeps its voice). */
  applied?(set: ProfileSet, key: string, data: D): boolean;
  /** Other items this one references, read from the set it came from. */
  deps?(set: ProfileSet, key: string): ItemRef[];
  /** Name of the item; `set` is the one the item was read from. */
  describe(set: ProfileSet, key: string, data: D): ItemLabel;
}

/** Erased form the registry stores. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyItemKind = ItemKind<any>;

export function defineKind<D>(kind: ItemKind<D>): ItemKind<D> {
  return kind;
}

/** Each kind's keys in `set`, listed once per kind (`list` may walk a whole
 * table, so callers going row by row look keys up here). */
export function keyIndex(
  set: ItemMembership,
): (kind: AnyItemKind) => ReadonlySet<string> {
  const listed = new Map<string, ReadonlySet<string>>();
  return (kind) => {
    let keys = listed.get(kind.id);
    if (!keys) {
      keys = new Set(kind.list(set));
      listed.set(kind.id, keys);
    }
    return keys;
  };
}

/** Older tracking records omitted the item's top-level placement only. */
export function withoutTopLevelPlacement(
  kind: AnyItemKind,
  data: unknown,
): unknown {
  if (!kind.placement || !data || typeof data !== "object") return data;
  const rest = { ...(data as Record<string, unknown>) };
  for (const field of kind.placement) delete rest[field];
  return rest;
}

/** `data` without the kind's placement fields: what versions are compared by. */
export function withoutPlacement(kind: AnyItemKind, data: unknown): unknown {
  const rest = withoutTopLevelPlacement(kind, data);
  if (!rest || typeof rest !== "object" || Array.isArray(rest)) return rest;
  return withoutMixedPlacement(kind.id, rest as Record<string, unknown>);
}

export function clone<T>(value: T): T {
  return deepCloneSettings(value);
}

export function kindTitle(id: KindId): string {
  return t(`share.kind.${id}` as MessageKey);
}

export function toKey(id: number | string): string {
  return String(id);
}

export function numericKey(key: string): number {
  return Number(key);
}

/** Unique, in first-seen order. */
export function uniqueKeys(keys: Iterable<string>): string[] {
  return [...new Set(keys)];
}

/** `list` with `id` present or absent, keeping the order of the rest. A
 * present id goes to `index` (clamped), or stays where it is. */
export function setMember<T>(
  list: readonly T[],
  id: T,
  member: boolean,
  index: number | null = null,
): T[] {
  const without = list.filter((item) => item !== id);
  if (!member) return without;
  const current = list.indexOf(id);
  if (index === null) {
    return current === -1 ? [...without, id] : [...list];
  }
  const at = Math.max(0, Math.min(index, without.length));
  return [...without.slice(0, at), id, ...without.slice(at)];
}

export function indexOrNull<T>(
  list: readonly T[] | undefined,
  id: T,
): number | null {
  const index = (list ?? []).indexOf(id);
  return index === -1 ? null : index;
}

/** `record` with `key` set to `value`, or removed when `value` is null. */
export function setRecord<V>(
  record: Record<string, V> | undefined,
  key: string,
  value: V | null | undefined,
): Record<string, V> {
  const next = { ...(record ?? {}) };
  if (value === null || value === undefined) delete next[key];
  else next[key] = clone(value);
  return next;
}

export function pickFields<T extends object>(
  source: T,
  fields: readonly string[],
): Record<string, unknown> {
  const record = source as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const field of fields) {
    if (record[field] !== undefined) out[field] = clone(record[field]);
  }
  return out;
}

export function assignFields<T extends object>(
  target: T,
  data: Record<string, unknown>,
  fields: readonly string[],
): void {
  const record = target as Record<string, unknown>;
  for (const field of fields) {
    if (data[field] === undefined) delete record[field];
    else record[field] = clone(data[field]);
  }
}

export const nullable = <S extends v.GenericSchema>(schema: S) =>
  v.optional(v.nullable(schema), null);
