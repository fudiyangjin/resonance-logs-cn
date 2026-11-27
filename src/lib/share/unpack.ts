/**
 * @file Unpacking a bundle: validates each item with its kind and rebuilds
 * the author's content as a `ProfileSet` (the "source"). Imports read items
 * back out of the source, so ids can be remapped on one coherent set before
 * anything touches the player's loadout.
 */
import * as v from "valibot";
import { kindOf, kindOrder } from "./registry";
import { OrderBook } from "./order-book";
import { emptyProfileSet, normalizeProfileSet } from "./profile-set";
import {
  refId,
  type ItemRef,
  type KindId,
  type ProfileSet,
  type ShareBundle,
  type ShareItem,
} from "./types";
import { collectClipIds } from "./voice";

export type UnpackedStatus = "ok" | "unsupported" | "invalid";

export type UnpackedItem = {
  /** `kind|key` as written in the bundle; stable across targets. */
  origin: string;
  ref: ItemRef;
  status: UnpackedStatus;
  issue?: string;
  /** Custom-audio clips the item's bindings play. */
  clips: string[];
};

export type Unpacked = {
  bundle: ShareBundle;
  items: UnpackedItem[];
  /** The author's content, with every valid item applied. */
  source: ProfileSet;
  /** Validated (and migrated) data of the `ok` items, by origin. */
  data: Map<string, unknown>;
};

/** `docs/MARKET_PROTOCOL.md`: an item key is at most 64 bytes. */
const MAX_KEY_BYTES = 64;
const utf8 = new TextEncoder();

/** Validates (and migrates) one item: every rule an item has lives here.
 * Exporting runs it too, so a bundle never carries an item this version
 * could not read back. */
export function readItem(item: ShareItem): {
  status: UnpackedStatus;
  data?: unknown;
  issue?: string;
} {
  const kind = kindOf(item.kind);
  if (!kind || item.v > kind.version) return { status: "unsupported" };
  let data = item.data;
  for (let version = item.v; version < kind.version; version += 1) {
    const step = kind.migrate?.[version];
    if (!step) return { status: "unsupported" };
    data = step(data);
  }
  const keyOk = kind.singleton
    ? item.key === ""
    : item.key !== "" && utf8.encode(item.key).length <= MAX_KEY_BYTES;
  if (!keyOk) return { status: "invalid", issue: "key" };
  const result = v.safeParse(kind.schema, data);
  if (!result.success) {
    const issue = result.issues[0];
    const path = issue ? v.getDotPath(issue) : null;
    return {
      status: "invalid",
      issue: issue ? (path ? `${path}: ${issue.message}` : issue.message) : "",
    };
  }
  return { status: "ok", data: result.output };
}

export function unpackBundle(bundle: ShareBundle): Unpacked {
  const items: UnpackedItem[] = [];
  const data = new Map<string, unknown>();
  for (const item of bundle.items) {
    const origin = refId(item);
    const read = readItem(item);
    const key = kindOf(item.kind)?.upgradeKey?.(item.key) ?? item.key;
    items.push({
      origin,
      ref: { kind: item.kind as KindId, key },
      status: read.status,
      ...(read.issue !== undefined ? { issue: read.issue } : {}),
      clips: read.status === "ok" ? collectClipIds(read.data) : [],
    });
    if (read.status === "ok") data.set(origin, read.data);
  }

  const source = emptyProfileSet();
  source.name = bundle.meta.loadoutName ?? bundle.meta.title;
  source.linkedTalentStageCfgId = bundle.meta.specCfgId;
  if (bundle.meta.classKey) source.skill.selectedClass = bundle.meta.classKey;
  for (const font of bundle.fonts)
    source.globals.fontNames[font.id] = font.name;
  const ordered = items
    .filter((item) => item.status === "ok")
    .sort((a, b) => kindOrder(a.ref.kind) - kindOrder(b.ref.kind));
  const ctx = {
    mode: "new" as const,
    orders: new OrderBook(),
    resolveFontId: (fontId: string | null) => fontId,
    importing: new Set(ordered.map((item) => item.origin)),
  };
  for (const item of ordered) {
    kindOf(item.ref.kind)!.apply(
      source,
      item.ref.key,
      data.get(item.origin),
      ctx,
    );
  }
  return { bundle, items, source: normalizeProfileSet(source), data };
}
