/**
 * @file Records of imports from share codes, to offer updates: which items
 * came from which version of a share, what the author's item was, and what
 * the loadout held right after the import.
 *
 * Updating puts items back where the last import put them (`pinnedKeys`),
 * preselects only items the author changed since (or added), and flags the
 * ones the player edited locally because the update overwrites them. Hashes
 * leave placement out: moving a panel is not an edit. Pure functions;
 * `imports.svelte.ts` stores the records.
 */
import { LOADOUT_PROFILE_FIELDS } from "$lib/loadout-lifecycle";
import type { Loadout } from "$lib/settings-store";
import { keyIndex, withoutPlacement, withoutTopLevelPlacement } from "./kind";
import { itemHash } from "./market";
import { withLegacyPanelStyle } from "./ownership";
import { resolveSelection, type ImportPlan, type PlanRow } from "./plan";
import { expandRowStyleRefs } from "./row-styles";
import { kindOf } from "./registry";
import {
  isMonsterPanelPresentation,
  refId,
  type KindId,
  type ProfileSet,
  type ShareBundle,
} from "./types";
import { collectClipIds } from "./voice";

export type ImportedItem = {
  /** Original profile slot; a replacement slot may contain an unrelated item with the same key. */
  profileId?: string;
  /** `kind|key` in the loadout. */
  ref: string;
  /** Hash of the author's item (bundle data). */
  source: string;
  /** Hash of the loadout's item right after the import. */
  local: string;
};

export type ShareImportRecord = {
  archived?: boolean;
  /** Explicit selections. Automatic dependencies alone do not keep a subscription alive. */
  roots?: string[];
  listingId: string;
  code: string;
  title: string;
  /** Author as shown when importing (nickname or `玩家#xxxxxx`). */
  author: string;
  rev: number;
  /** Unix milliseconds. */
  importedAt: number;
  loadoutId: string;
  /** Imported items, by origin (`kind|key` as written in the bundle). */
  items: Record<string, ImportedItem>;
  /** Every origin the imported versions offered, imported or not: an item
   * missing here is new in a later version. */
  seen: string[];
};

export const MAX_IMPORT_RECORDS = 100;

export function groupShareImports(records: readonly ShareImportRecord[]) {
  const groups = new Map<string, ShareImportRecord[]>();
  for (const record of records) {
    const rows = groups.get(record.loadoutId);
    if (rows) rows.push(record);
    else groups.set(record.loadoutId, [record]);
  }
  return [...groups];
}

/** Hash of each bundle item, by origin: its data and the recordings it plays
 * (an author can replace a clip's audio without touching the item). */
function sourceHashes(
  bundle: ShareBundle,
  rows: readonly PlanRow[],
): Map<string, string> {
  const audio = new Map(bundle.assets.map((asset) => [asset.id, asset.sha256]));
  const valid = new Set(
    rows.filter((row) => row.selectable).map((row) => row.origin),
  );
  const layout = bundle.items.find(
    (item) => item.kind === "layout.skill" && item.key === "",
  )?.data;
  return new Map(
    bundle.items
      .filter((item) => valid.has(refId(item)))
      .map((item) => {
        const kind = kindOf(item.kind);
        const raw =
          item.kind === "skill.style"
            ? withLegacyPanelStyle(item.data, layout)
            : item.data;
        const data = kind ? withoutPlacement(kind, raw) : raw;
        const clips = collectClipIds(item.data)
          .sort()
          .map((id) => audio.get(id) ?? null);
        return [
          refId(item),
          itemHash(clips.length > 0 ? { data, clips } : data),
        ];
      }),
  );
}

/** Hash of the loadout's item for `row`; `null` when the loadout has none. */
function localHash(
  set: ProfileSet,
  keys: ReturnType<typeof keyIndex>,
  row: PlanRow,
): string | null {
  const kind = kindOf(row.kind);
  if (!kind || !keys(kind).has(row.ref.key)) return null;
  return itemHash(withoutPlacement(kind, kind.extract(set, row.ref.key)));
}

/** Composites are global. Layout singletons include fixed panels that survive
 * a profile switch. Individual groups still track their original profile. */
export function tracksProfile(kind: KindId) {
  return (
    kind !== "buff.composite" &&
    kind !== "layout.skill" &&
    kind !== "layout.monster"
  );
}

/** Origin -> key in the loadout, of every item the record holds. */
export function pinnedKeys(
  record: ShareImportRecord,
  target?: Loadout,
): Map<string, string> {
  const pins = new Map<string, string>();
  for (const [origin, item] of Object.entries(record.items)) {
    const split = item.ref.indexOf("|");
    const kind = kindOf(item.ref.slice(0, split));
    if (
      target &&
      item.profileId &&
      kind &&
      tracksProfile(kind.id) &&
      item.profileId !== target[LOADOUT_PROFILE_FIELDS[kind.domain]]
    )
      continue;
    pins.set(origin, item.ref.slice(split + 1));
  }
  return pins;
}

/**
 * The record after importing `rows` into `target` (read back after the
 * commit). Items imported from this share before and not imported now stay.
 */
export function buildImportRecord(input: {
  previous: ShareImportRecord | null;
  listing: {
    listingId: string;
    code: string;
    title: string;
    author: string;
    rev: number;
  };
  loadoutId: string;
  bundle: ShareBundle;
  rows: readonly PlanRow[];
  selected?: ReadonlySet<string> | undefined;
  target: ProfileSet;
  now: number;
}): ShareImportRecord {
  const sources = sourceHashes(input.bundle, input.rows);
  // Hashed as drawn, like the import compared it (`planImport`).
  const target = expandRowStyleRefs(input.target);
  const keys = keyIndex(target);
  const items: Record<string, ImportedItem> = {
    ...(input.previous?.items ?? {}),
  };
  for (const row of input.rows) {
    const source = sources.get(row.origin);
    const local = localHash(target, keys, row);
    if (source === undefined || local === null) continue;
    items[row.origin] = { ref: refId(row.ref), source, local };
  }
  const seen = new Set([
    ...(input.previous?.seen ?? []),
    ...input.bundle.items.map(refId),
  ]);
  return {
    ...input.listing,
    roots: [
      ...new Set([
        ...(input.previous?.roots ?? Object.keys(input.previous?.items ?? {})),
        ...input.rows
          .filter(
            (r) =>
              items[r.origin] &&
              (!input.selected || input.selected.has(r.origin)),
          )
          .map((r) => r.origin),
      ]),
    ],
    importedAt: input.now,
    loadoutId: input.loadoutId,
    items,
    seen: [...seen],
  };
}

/** Rows an update should preselect: items imported before that the author
 * changed since, and items new in this version; never items the player
 * skipped, nor ones the loadout already holds in the new version. */
export function updateSelection(
  plan: ImportPlan,
  bundle: ShareBundle,
  record: ShareImportRecord,
): Set<string> {
  const sources = sourceHashes(bundle, plan.rows);
  const seen = new Set(record.seen);
  const edited = localEdits(plan, record);
  return new Set(
    plan.rows
      .filter((row) => {
        if (
          !row.selectable ||
          // Only an explicit choice may replace a layout. A newly added
          // panel still brings its own placement via resolveSelection.
          row.category === "layout" ||
          edited.has(row.origin) ||
          (row.state !== "new" &&
            plan.mode === "merge" &&
            isMonsterPanelPresentation(row.kind)) ||
          (row.state !== "new" && row.state !== "differs")
        ) {
          return false;
        }
        const imported = record.items[row.origin];
        return imported
          ? imported.source !== sources.get(row.origin)
          : !seen.has(row.origin);
      })
      .map((row) => row.origin),
  );
}

/** Rows the player changed in the loadout since importing them, removing
 * them included (an update would bring them back). */
export function localEdits(
  plan: ImportPlan,
  record: ShareImportRecord,
): Set<string> {
  const target = expandRowStyleRefs(plan.target);
  const keys = keyIndex(target);
  return new Set(
    plan.rows
      .filter((row) => {
        if (row.kind === "layout.monsterBuffPanel" && row.state !== "new")
          return false;
        const imported = record.items[row.origin];
        if (!imported) return false;
        if (plan.pinned && !plan.pinned.has(row.origin)) return true;
        if (localHash(target, keys, row) === imported.local) return false;
        // A record from before per-loadout layouts hashed nested placement.
        // Do not treat the format change itself as a local edit.
        const kind = kindOf(row.kind);
        if (!kind || !keys(kind).has(row.ref.key)) return true;
        const data = kind.extract(target, row.ref.key);
        return (
          itemHash(withoutTopLevelPlacement(kind, data)) !== imported.local
        );
      })
      .map((row) => row.origin),
  );
}

export function unconfirmedDependencies(
  plan: ImportPlan,
  selected: ReadonlySet<string>,
  record: ShareImportRecord,
) {
  const { rows, auto } = resolveSelection(plan, selected);
  const edited = localEdits(plan, record);
  return rows.filter((row) => auto.has(row.origin) && edited.has(row.origin));
}

/** Adds or replaces the record of one share in one loadout, newest first. */
export function upsertRecord(
  records: readonly ShareImportRecord[],
  record: ShareImportRecord,
): ShareImportRecord[] {
  return [
    record,
    ...records.filter(
      (item) =>
        item.listingId !== record.listingId ||
        item.loadoutId !== record.loadoutId,
    ),
  ].slice(0, MAX_IMPORT_RECORDS);
}
