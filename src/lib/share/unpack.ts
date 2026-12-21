/**
 * @file Unpacking a bundle: validates each item with its kind and rebuilds
 * the author's content as a `ProfileSet` (the "source"). Imports read items
 * back out of the source, so ids can be remapped on one coherent set before
 * anything touches the player's loadout. Positions and sizes are moved onto
 * this machine's screen here, once, so everything after sees them as local.
 */
import * as v from "valibot";
import type { Panels } from "$lib/hud-layout/model";
import type { LayoutTransform } from "$lib/hud-layout/transform";
import { kindOf, kindOrder } from "./registry";
import { OrderBook } from "./order-book";
import { withLegacyPanelStyle } from "./ownership";
import { detachedPanelsSchema, readDetachedPanels } from "./placement";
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
  /** Validated (and migrated) data of the `ok` items, by origin, moved
   * onto this machine's screen. */
  data: Map<string, unknown>;
  /** Geometry from standalone layout items, including panels absent in source. */
  panels: Panels;
  /** Origins whose positions or sizes the move changed. */
  moved: ReadonlySet<string>;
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
  panels?: Panels;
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
  if (
    kind.category === "layout" &&
    kind.id !== "layout.damage" &&
    data &&
    typeof data === "object" &&
    "panels" in data
  ) {
    const panels = v.safeParse(detachedPanelsSchema, data.panels);
    if (!panels.success) return { status: "invalid", issue: "panels" };
    return { status: "ok", data: result.output, panels: panels.output };
  }
  return { status: "ok", data: result.output };
}

/**
 * `relayout` moves the author's positions and sizes onto this machine's
 * layout frame (`hud-layout/local-frame`); `null` keeps them as written.
 */
export function unpackBundle(
  bundle: ShareBundle,
  relayout: LayoutTransform | null = null,
): Unpacked {
  const items: UnpackedItem[] = [];
  const data = new Map<string, unknown>();
  const panels: Panels = {};
  const moved = new Set<string>();
  for (const item of bundle.items) {
    const origin = refId(item);
    const read = readItem(item);
    const kind = kindOf(item.kind);
    const key = kind?.upgradeKey?.(item.key) ?? item.key;
    items.push({
      origin,
      ref: { kind: item.kind as KindId, key },
      status: read.status,
      ...(read.issue !== undefined ? { issue: read.issue } : {}),
      clips: read.status === "ok" ? collectClipIds(read.data) : [],
    });
    if (read.status === "ok") {
      if (read.panels) {
        const extra = readDetachedPanels(origin, read.panels, relayout);
        Object.assign(panels, extra);
        if (relayout && JSON.stringify(extra) !== JSON.stringify(read.panels))
          moved.add(origin);
      }
      const local =
        relayout && kind?.relayout
          ? kind.relayout(read.data, relayout)
          : read.data;
      if (
        local !== read.data &&
        JSON.stringify(local) !== JSON.stringify(read.data)
      ) {
        moved.add(origin);
      }
      data.set(origin, local);
    }
  }

  if (data.has("skill.style|") && data.has("layout.skill|"))
    data.set(
      "skill.style|",
      withLegacyPanelStyle(data.get("skill.style|"), data.get("layout.skill|")),
    );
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
    unpacking: true,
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
  return {
    bundle,
    items,
    source: normalizeProfileSet(source),
    data,
    panels,
    moved,
  };
}
