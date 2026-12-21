/** Import receipts and the pure undo planner. Only real stored differences are
 * persisted. Item refs add the user-facing names and dependency information. */
import {
  clone,
  keyIndex,
  withoutPlacement,
  withoutTopLevelPlacement,
  type AnyItemKind,
} from "./kind";
import { itemHash } from "./market";
import { kindOf } from "./registry";
import { PANEL_ATTR_STYLE_FIELDS } from "./ownership";
import {
  differences,
  resourceContainer,
  reverseChange,
  type Change,
  type Path,
} from "./undo-diff";
import { refId, type ProfileSet, type ItemRef } from "./types";
import {
  LOADOUT_PROFILE_FIELDS,
  type LoadoutPart,
} from "$lib/loadout-lifecycle";
import type { Loadout } from "$lib/settings-store";
import type { ShareImportRecord } from "./imports";
import type { PlanRow } from "./plan";

export const HISTORY_LIMIT = 20;
export type Part = LoadoutPart | "globals";
type Write = Change & { owners: string[] };
type Entry = {
  ref: ItemRef;
  dependency?: true;
  title: string;
  deps: string[];
  added: boolean;
  content: string;
  placement: string;
};

export type ImportReceipt = {
  /** Older receipts hashed panel width as part of the shared content. */
  fingerprintVersion?: 2;
  id: string;
  time: number;
  title: string;
  target: Loadout;
  created: boolean;
  createdHash?: string;
  writes: Write[];
  entries: Entry[];
  fonts: string[];
  listing?: { id: string; code: string; rev: number };
  previous: ShareImportRecord | null;
  undone?: boolean;
};

/** Index which item wrote each path during apply, including writes to other
 * items (a monster buff can move between two panels). No proxies escape apply. */
export class ImportWrites {
  readonly index = new PathIndex();
  apply(set: ProfileSet, row: PlanRow, run: (set: ProfileSet) => void) {
    const trace = (part: Part) => {
      const target = set[part] as unknown as Record<string, unknown>;
      const before = new Map<string, unknown>();
      const capture = (key: string) => {
        if (!before.has(key))
          before.set(
            key,
            target[key] === undefined ? undefined : clone(target[key]),
          );
      };
      const proxy = new Proxy(target, {
        get(obj, key) {
          if (typeof key === "string") capture(key);
          return Reflect.get(obj, key);
        },
        set(obj, key, value) {
          if (typeof key === "string") capture(key);
          return Reflect.set(obj, key, value);
        },
      });
      return {
        proxy,
        record: () => {
          for (const [key, old] of before) {
            for (const change of differences(old, target[key], [part, key]))
              if (!change.emptyContainer)
                this.index.add(change.path, refId(row.ref));
          }
        },
      };
    };
    const domain = trace(row.domain);
    const globals = trace("globals");
    run({
      ...set,
      [row.domain]: domain.proxy,
      globals: globals.proxy as ProfileSet["globals"],
    });
    domain.record();
    globals.record();
  }
}

/** Includes both parents and descendants, e.g. removing a panel conflicts
 * with changing one of its members. Lookup cost depends on path depth. */
class PathIndex {
  private paths = new Map<string, Set<string>>();
  private children = new Map<string, Set<string>>();

  add(path: Path, ref: string) {
    for (let i = 1; i <= path.length; i++) {
      const map = i === path.length ? this.paths : this.children;
      const key = JSON.stringify(path.slice(0, i));
      const refs = map.get(key) ?? new Set<string>();
      refs.add(ref);
      map.set(key, refs);
    }
  }

  owners(path: Path): string[] {
    const refs = new Set(this.children.get(JSON.stringify(path)));
    for (let i = 1; i <= path.length; i++) {
      for (const ref of this.paths.get(JSON.stringify(path.slice(0, i))) ?? [])
        refs.add(ref);
    }
    return [...refs];
  }
}

const panelPrefixes: Partial<Record<ItemRef["kind"], string>> = {
  "skill.cdRegion": "game:skillCd:",
  "buff.monitor": "game:buff:",
  "buff.group": "game:buffGroup:",
  "panel.custom": "game:customPanel:",
  "monster.buffPanel": "monster:buff:",
  "damage.group": "damage:",
};

export function panelTarget(ref: ItemRef) {
  const prefix = panelPrefixes[ref.kind];
  return prefix && prefix + ref.key;
}

function fingerprints(
  kind: AnyItemKind,
  set: ProfileSet,
  key: string,
  legacy = false,
) {
  const data = kind.extract(set, key);
  const strip = legacy ? withoutTopLevelPlacement : withoutPlacement;
  let content = strip(kind, data);
  // Rank changes caused by adding a neighbour do not edit a monitor.
  if (content && typeof content === "object" && !Array.isArray(content)) {
    const fields = { ...(content as Record<string, unknown>) };
    for (const name of ["monitored", "priority"])
      if (typeof fields[name] === "number") fields[name] = true;
    content = fields;
  }
  let placement = (kind.placement ?? [])
    .filter((k) => k !== "index")
    .map((k) => data[k]);
  if (kind.id === "monster.buffPanel") {
    placement = [kindOf("layout.monsterBuffPanel")!.extract(set, key)];
    const style = kindOf("monster.buffPanelStyle")!;
    const values = style.extract(set, key);
    if (!legacy && values.rowWidth !== undefined)
      placement.push(values.rowWidth);
    content = [content, strip(style, values)];
  }
  if (
    !legacy &&
    kind.id === "panel.custom" &&
    data.style.rowWidth !== undefined
  )
    placement.push(data.style.rowWidth);
  return { content: itemHash(content), placement: itemHash(placement) };
}

export function receiptData(
  before: ProfileSet,
  after: ProfileSet,
  rows: readonly PlanRow[],
  trace: ImportWrites,
  selected?: ReadonlySet<string>,
) {
  const had = keyIndex(before);
  const has = keyIndex(after);
  const entries: Entry[] = [];
  for (const row of rows) {
    const kind = kindOf(row.kind)!;
    if (!has(kind).has(row.ref.key)) continue;
    entries.push({
      ref: row.ref,
      ...(selected && !selected.has(row.origin)
        ? { dependency: true as const }
        : {}),
      title: row.title,
      deps: (kind.deps?.(after, row.ref.key) ?? []).map(refId),
      added: !had(kind).has(row.ref.key),
      ...fingerprints(kind, after, row.ref.key),
    });
  }
  const writes = differences(before, after)
    .filter(
      ({ path }) =>
        ["skill", "monster", "live", "damage", "globals"].includes(
          String(path[0]),
        ) &&
        !(
          path[0] === "globals" &&
          ["fontNames", "rowStyles"].includes(String(path[1]))
        ),
    )
    .map((c) => ({ ...c, owners: trace.index.owners(c.path) }));
  // A region/group owns its displayed members as well as the members'
  // references back to it. Keeping a moved container must keep those rows.
  for (const entry of entries.filter(
    (e) => e.added && ["skill.cdRegion", "buff.group"].includes(e.ref.kind),
  )) {
    for (const member of entries)
      if (member.deps.includes(refId(entry.ref)))
        entry.deps.push(refId(member.ref));
  }
  return { entries, writes, fingerprintVersion: 2 as const };
}

function scope(target: Loadout, part: Part) {
  return part === "globals" ? "globals" : target[LOADOUT_PROFILE_FIELDS[part]];
}

/** Pre-split receipts recorded a resource's first override as one object. */
function receiptWrites(receipt: ImportReceipt): Write[] {
  if (receipt.fingerprintVersion) return receipt.writes;
  return receipt.writes.flatMap((write) =>
    !write.emptyContainer && resourceContainer(write.path)
      ? differences(write.before, write.after, write.path).map((change) => ({
          ...change,
          owners: write.owners,
        }))
      : [write],
  );
}

/** A single layout row can contain both fixed panels and groups whose keys
 * belong to a particular profile binding. Use the same scope for undo and
 * for deciding which newer imports conflict. */
function writeScope({ path }: Change): "profile" | "loadout" | "binding" {
  const [domain, key, entry, field] = path;
  if (domain === "damage")
    return key === "groups" && field === "layout" ? "binding" : "profile";
  if (domain !== "skill" && domain !== "monster") return "profile";
  if (key === "overlayPositions" || key === "overlaySizes") {
    if (PANEL_ATTR_STYLE_FIELDS.some((name) => name === entry))
      return "profile";
    return entry === "iconBuffPositions" ||
      entry === "categoryIconPositions" ||
      entry === "iconBuffSizes" ||
      entry === "categoryIconSizes"
      ? "binding"
      : "loadout";
  }
  if (path.at(-1) === "rowWidth")
    return typeof entry === "object" ? "binding" : "loadout";
  if (path.includes("nudge")) return "loadout";
  if (key === "individualMonitorAllGroup")
    return entry === "position" || entry === "iconSize" ? "loadout" : "profile";
  if (field !== "position" && field !== "scale" && field !== "iconSize")
    return "profile";
  return [
    "resourceSectionLayouts",
    "customPanelGroups",
    "skillCdRegions",
    "buffGroups",
    "monsterBuffPanels",
  ].includes(String(key))
    ? "binding"
    : "profile";
}

export function itemAddress(target: Loadout, ref: ItemRef) {
  const part =
    ref.kind === "buff.composite" ? "globals" : kindOf(ref.kind)!.domain;
  const owner = kindOf(ref.kind)?.category === "layout" ? target.id : null;
  return JSON.stringify([scope(target, part), owner, refId(ref)]);
}

export function blockingImports(
  receipt: ImportReceipt,
  newer: readonly ImportReceipt[],
) {
  const index = new PathIndex();
  const address = (target: Loadout, change: Write): Path => {
    const owner = writeScope(change);
    return [
      JSON.stringify([
        owner === "loadout" ? null : scope(target, change.path[0] as Part),
        owner === "profile" ? null : target.id,
      ]),
      ...change.path,
      ...(change.point ? ["$point"] : []),
    ];
  };
  for (const change of receiptWrites(receipt))
    if (!change.emptyContainer)
      index.add(address(receipt.target, change), "write");
  const made = new Set(
    receipt.entries
      .filter((e) => e.added)
      .map((e) => itemAddress(receipt.target, e.ref)),
  );
  return newer
    .filter((other) => {
      if (other.undone) return false;
      if (
        receipt.listing &&
        other.listing?.id === receipt.listing.id &&
        receipt.target.id === other.target.id &&
        other.listing.rev !== receipt.listing.rev
      )
        return true;
      return (
        receiptWrites(other).some(
          (change) =>
            !change.emptyContainer &&
            index.owners(address(other.target, change)).length > 0,
        ) ||
        other.entries.some(
          (e) =>
            made.has(itemAddress(other.target, e.ref)) ||
            e.deps.some((dep) => made.has(addressOf(other.target, dep))),
        )
      );
    })
    .map(({ id, title, listing, time }) => ({
      id,
      title,
      rev: listing?.rev,
      time,
    }));
}

function addressOf(target: Loadout, id: string) {
  const split = id.indexOf("|");
  return itemAddress(target, {
    kind: id.slice(0, split) as ItemRef["kind"],
    key: id.slice(split + 1),
  });
}

/** Other items still using objects the import created. For same-profile items
 * originally supplied together only a retained dependant keeps its dependency. */
export function referencedAdditions(
  receipt: ImportReceipt,
  sets: readonly { loadout: Loadout; set: ProfileSet }[],
  kinds: readonly AnyItemKind[],
  draft: ProfileSet,
) {
  const added = new Map(
    receipt.entries
      .filter((e) => e.added)
      .map((e) => [itemAddress(receipt.target, e.ref), refId(e.ref)]),
  );
  const retained = new Set<string>();
  for (const { loadout, set: original } of sets) {
    const set = { ...original, globals: draft.globals };
    for (const part of Object.keys(LOADOUT_PROFILE_FIELDS) as LoadoutPart[]) {
      if (scope(loadout, part) === scope(receipt.target, part))
        Object.assign(set, { [part]: draft[part] });
    }
    // Some kinds resolve references against the catalogue. Keep definitions
    // available to that lookup while walking only the surviving monitors.
    const lookup = {
      ...set,
      skill: {
        ...set.skill,
        userCounterRules: original.skill.userCounterRules ?? [],
      },
      globals: { ...set.globals, composites: original.globals.composites },
    };
    for (const kind of kinds) {
      if (!kind.deps) continue;
      for (const key of kind.list(set)) {
        for (const dep of kind.deps(lookup, key)) {
          const origin = added.get(itemAddress(loadout, dep));
          if (origin) retained.add(origin);
        }
      }
    }
  }
  return retained;
}

export function planUndo(
  receipt: ImportReceipt,
  current: ProfileSet,
  available: Set<Part>,
  external: Set<string>,
  removeMoved: boolean,
  loadout: Loadout | null = receipt.target,
  movedElsewhere: ReadonlySet<string> = new Set(),
) {
  const draft = clone(current);
  const keys = keyIndex(current);
  const keep = new Set(external);
  const moved = new Set<string>();
  const forced = new Set<string>();
  for (const entry of receipt.entries) {
    const kind = kindOf(entry.ref.kind)!;
    const id = refId(entry.ref);
    if (!available.has(kind.id === "buff.composite" ? "globals" : kind.domain))
      continue;
    if (!keys(kind).has(entry.ref.key)) {
      keep.add(id);
      continue;
    }
    const now = fingerprints(
      kind,
      current,
      entry.ref.key,
      !receipt.fingerprintVersion,
    );
    if (
      entry.added &&
      now.content === entry.content &&
      (movedElsewhere.has(id) ||
        (panelTarget(entry.ref) && now.placement !== entry.placement))
    ) {
      moved.add(id);
      if (removeMoved) forced.add(id);
      else keep.add(id);
    } else if (kind.category === "content" && now.content !== entry.content)
      keep.add(id);
  }
  // Keep the content needed to display a retained panel.
  let count;
  do {
    count = keep.size;
    for (const e of receipt.entries)
      if (keep.has(refId(e.ref))) for (const dep of e.deps) keep.add(dep);
  } while (count !== keep.size);
  const keptChanges: Write[] = [];
  for (const change of [...receiptWrites(receipt)].reverse()) {
    const part = change.path[0] as Part;
    const owner = writeScope(change);
    if (owner !== "loadout" && !available.has(part)) continue;
    if (owner !== "profile" && !loadout) continue;
    if (
      owner === "binding" &&
      loadout &&
      scope(loadout, part) !== scope(receipt.target, part)
    )
      continue;
    if (
      change.owners.some((k) => keep.has(k)) ||
      !reverseChange(
        draft,
        change,
        change.owners.some((k) => forced.has(k)),
      )
    )
      keptChanges.push(change);
  }
  const keptIds = new Set(keptChanges.flatMap((c) => c.owners));
  return {
    draft,
    kept: receipt.entries
      .filter((e) => keptIds.has(refId(e.ref)))
      .map((e) => e.title),
    moved: receipt.entries
      .filter((e) => moved.has(refId(e.ref)))
      .map((e) => e.title),
    keptChanges: keptChanges.length,
  };
}
