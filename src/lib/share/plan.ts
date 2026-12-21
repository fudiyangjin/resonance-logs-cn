/**
 * @file Planning an import: remaps ids that collide with the target, then
 * compares every bundle item with what the target holds. An update puts the
 * items an earlier import wrote back under the ids they got then (`pinned`).
 *
 * Rows are keyed by `origin` (the item as written in the bundle), so a
 * player's selection survives switching the target loadout even though the
 * remapped keys may differ per target.
 */
import { indexMonsterBuffs } from "$lib/monster-buff-panels";
import {
  allocateBuffCompositeId,
  mapProfileBuffIds,
  type BuffComposite,
} from "$lib/buff-composites";
import type { SkillDamageFont } from "$lib/skill-damage-settings";
import { getCounterRules } from "$lib/skill-mappings";
import { nextUserCounterRuleId } from "$lib/user-counter-rules";
import {
  clone,
  keyIndex,
  kindTitle,
  pickFields,
  withoutPlacement,
} from "./kind";
import { PANEL_ATTR_STYLE_FIELDS } from "./ownership";
import { planPlacement, retainOmittedLayout } from "./placement";
import { buffName, className, skillClassKey } from "./names";
import { kindOf, kindOrder } from "./registry";
import {
  isMonsterPanelPresentation,
  refId,
  type Category,
  type Domain,
  type ItemRef,
  type KindId,
  type ProfileSet,
  type ShareAsset,
  type ShareMeta,
} from "./types";
import type { Unpacked } from "./unpack";
import { expandRowStyleRefs } from "./row-styles";

export type ImportMode = "merge" | "new";

export type RowState = "new" | "differs" | "same" | "unsupported" | "invalid";

export type PlanRow = {
  /** `kind|key` as written in the bundle. */
  origin: string;
  /** The item in `plan.source` / the target, after id remapping. */
  ref: ItemRef;
  kind: KindId;
  domain: Domain;
  category: Category;
  singleton: boolean;
  title: string;
  subtitle?: string;
  state: RowState;
  /** Why an `invalid` row could not be read (field path and message). */
  issue?: string;
  /** Top-level fields that differ from the target's item. */
  changes: string[];
  /** Origins of the rows this one references. */
  deps: string[];
  clips: string[];
  /** Name of the class a skill item belongs to, when it is not the target's. */
  foreignClass: string | null;
  selectable: boolean;
  defaultSelected: boolean;
  /** Position in the bundle, to keep the author's order within a kind. */
  index: number;
};

export type ImportPlan = {
  mode: ImportMode;
  rows: PlanRow[];
  byOrigin: ReadonlyMap<string, PlanRow>;
  /** The author's content, with ids remapped for this target. */
  source: ProfileSet;
  /** Validated data of the bundle's items, by origin (see `rowData`). */
  bundleData: ReadonlyMap<string, unknown>;
  /** Geometry from companion items or standalone layout rows. */
  placement: ReturnType<typeof planPlacement>;
  pinned: PlanOptions["pinned"];
  target: ProfileSet;
  assets: ReadonlyMap<string, ShareAsset>;
  fonts: readonly SkillDamageFont[];
  meta: ShareMeta;
};

/**
 * The data a row imports. Layout items as the bundle holds them: they name
 * containers by id, which the bundle may not carry (a layout shared alone),
 * so the source set cannot keep them. Composite icons use remapped ids.
 * Everything else from the remapped source.
 */
export function rowData(
  plan: Pick<ImportPlan, "source" | "bundleData">,
  row: Pick<PlanRow, "kind" | "origin" | "ref">,
): unknown {
  const kind = kindOf(row.kind)!;
  return kind.category === "layout" ||
    kind.id === "monster.buffPanel" ||
    kind.id === "monster.buff"
    ? plan.bundleData.get(row.origin)
    : kind.extract(plan.source, row.ref.key);
}

export type PlanOptions = {
  mode: ImportMode;
  /** Origin -> key in the target, of the items an earlier import of this
   * share wrote there (its record): an update replaces those instead of
   * adding copies under fresh ids. */
  pinned?: ReadonlyMap<string, string>;
};

/** Stable JSON: key order does not matter. */
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(
          Object.entries(item as Record<string, unknown>).sort(([a], [b]) =>
            a < b ? -1 : a > b ? 1 : 0,
          ),
        )
      : item,
  );
}

// --- Id remapping -----------------------------------------------------------

type IdMaps = {
  composites: Map<number, number>;
  counters: Map<number, number>;
};

/**
 * Source id -> target id. A pinned item goes back to the id it got the last
 * time, if the target still has it; any other id the target uses for
 * something else (or that a pinned item now holds) gets a fresh one.
 */
function remapIds<T>(input: {
  kind: KindId;
  source: readonly T[];
  target: readonly T[];
  id: (item: T) => number;
  shape: (item: T) => string;
  pinned: ReadonlyMap<string, string>;
  /** An id not in `taken`. */
  allocate: (taken: readonly number[]) => number;
}): Map<number, number> {
  const { id, shape } = input;
  const local = new Map(input.target.map((item) => [id(item), item]));
  const map = new Map<number, number>();
  for (const item of input.source) {
    const key = input.pinned.get(
      refId({ kind: input.kind, key: String(id(item)) }),
    );
    if (key !== undefined && local.has(Number(key)))
      map.set(id(item), Number(key));
  }
  const claimed = new Set(map.values());
  const taken = [...local.keys(), ...input.source.map(id)];
  for (const item of input.source) {
    if (map.has(id(item))) continue;
    const mine = local.get(id(item));
    if (!claimed.has(id(item)) && (!mine || shape(mine) === shape(item)))
      continue;
    const fresh = input.allocate(taken);
    taken.push(fresh);
    map.set(id(item), fresh);
  }
  for (const [from, to] of map) if (from === to) map.delete(from);
  return map;
}

function compositeShape(composite: BuffComposite): string {
  const { id: _id, ...rest } = composite;
  void _id;
  return canonical(rest);
}

/** Composites are global and get random ids, but two players' can still
 * collide. */
function remapComposites(
  source: ProfileSet,
  target: ProfileSet,
  pinned: ReadonlyMap<string, string>,
): Map<number, number> {
  const map = remapIds({
    kind: "buff.composite",
    source: source.globals.composites,
    target: target.globals.composites,
    id: (composite) => composite.id,
    shape: compositeShape,
    pinned,
    allocate: (taken) =>
      allocateBuffCompositeId(taken.map((id) => ({ id }) as BuffComposite)),
  });
  if (map.size === 0) return map;
  const mapped = mapProfileBuffIds(
    { ...source.skill, id: "share" },
    (id) => map.get(id) ?? id,
  );
  const { id: _id, ...skill } = mapped;
  void _id;
  source.skill = skill;
  source.globals.composites = source.globals.composites.map((composite) =>
    map.has(composite.id)
      ? { ...composite, id: map.get(composite.id)! }
      : composite,
  );
  return map;
}

function counterShape(rule: {
  name: string;
  sources: unknown;
  effectSlots: unknown;
}): string {
  return canonical({
    name: rule.name,
    sources: rule.sources,
    effectSlots: rule.effectSlots,
  });
}

/** User counter ids count up per profile, so two players' rules collide. */
function remapCounters(
  source: ProfileSet,
  target: ProfileSet,
  pinned: ReadonlyMap<string, string>,
): Map<number, number> {
  const sourceRules = source.skill.userCounterRules ?? [];
  const presets = getCounterRules();
  const map = remapIds({
    kind: "counter.user",
    source: sourceRules,
    target: target.skill.userCounterRules ?? [],
    id: (rule) => rule.ruleId,
    shape: counterShape,
    pinned,
    allocate: (taken) =>
      nextUserCounterRuleId(
        taken.map((ruleId) => ({ ruleId })),
        presets,
      ),
  });
  if (map.size === 0) return map;
  source.skill.userCounterRules = sourceRules.map((rule) =>
    map.has(rule.ruleId) ? { ...rule, ruleId: map.get(rule.ruleId)! } : rule,
  );
  source.skill.customPanelGroups = (source.skill.customPanelGroups ?? []).map(
    (group) => ({
      ...group,
      entries: group.entries.map((entry) =>
        entry.sourceType === "counter" && map.has(entry.sourceId)
          ? { ...entry, sourceId: map.get(entry.sourceId)! }
          : entry,
      ),
    }),
  );
  return map;
}

function remapKey(kind: KindId, key: string, maps: IdMaps): string {
  const id = Number(key);
  if (
    (kind === "buff.monitor" ||
      kind === "buff.coverage" ||
      kind === "buff.composite") &&
    maps.composites.has(id)
  ) {
    return String(maps.composites.get(id));
  }
  if (kind === "counter.user" && maps.counters.has(id)) {
    return String(maps.counters.get(id));
  }
  return key;
}

// --- Rows -------------------------------------------------------------------

function changedFields(target: unknown, source: unknown): string[] {
  if (
    !target ||
    !source ||
    typeof target !== "object" ||
    typeof source !== "object" ||
    Array.isArray(target) ||
    Array.isArray(source)
  ) {
    return [];
  }
  const a = target as Record<string, unknown>;
  const b = source as Record<string, unknown>;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
    (field) => canonical(a[field]) !== canonical(b[field]),
  );
}

/** What an import takes unless the player says otherwise: into a new
 * loadout everything (items equal to its defaults too, so an update follows
 * them); into one the player has, what is new or different, content only. */
function defaultSelection(
  mode: ImportMode,
  category: Category,
  state: RowState,
): boolean {
  if (mode === "new")
    return state === "new" || state === "differs" || state === "same";
  return (state === "new" || state === "differs") && category === "content";
}

export function planImport(
  unpacked: Unpacked,
  target: ProfileSet,
  options: PlanOptions,
): ImportPlan {
  const source = clone(unpacked.source);
  const pinned = options.pinned ?? new Map<string, string>();
  const maps: IdMaps = {
    composites: remapComposites(source, target, pinned),
    counters: remapCounters(source, target, pinned),
  };
  const bundleData = new Map(unpacked.data);
  const style = bundleData.get("skill.style|");
  if (style && typeof style === "object" && !("overlaySizes" in style)) {
    // A style-only export from an older app has no attribute text settings.
    Object.assign(
      source.skill.overlaySizes,
      pickFields(target.skill.overlaySizes, PANEL_ATTR_STYLE_FIELDS),
    );
  }
  const layout = bundleData.get("layout.skill|");
  if (maps.composites.size && layout) {
    bundleData.set("layout.skill|", {
      ...layout,
      overlayPositions: source.skill.overlayPositions,
      overlaySizes: source.skill.overlaySizes,
    });
  }
  if (options.mode === "merge")
    retainOmittedLayout(target, bundleData, unpacked.bundle, maps.composites);
  const placement = planPlacement(source, target, unpacked);
  const changedLayouts = new Set(
    placement.filter((item) => item.differs).map((item) => item.layout),
  );
  const sourceKeys = keyIndex(source);
  const targetKeys = keyIndex(target);
  // Compared as drawn: a panel following a shared style is the same as an
  // item holding the same values.
  const drawnTarget = expandRowStyleRefs(target);
  // In a new loadout the skill items join the author's class.
  const targetClass =
    options.mode === "new"
      ? source.skill.selectedClass
      : target.skill.selectedClass;

  const originByRef = new Map<string, string>();
  const rows: PlanRow[] = unpacked.items.map((item, index): PlanRow => {
    const kind = kindOf(item.ref.kind);
    const key = kind ? remapKey(kind.id, item.ref.key, maps) : item.ref.key;
    const ref: ItemRef = { kind: item.ref.kind, key };
    originByRef.set(refId(ref), item.origin);
    const base = {
      origin: item.origin,
      ref,
      kind: item.ref.kind,
      domain: kind?.domain ?? "skill",
      category: kind?.category ?? "content",
      singleton: kind?.singleton ?? false,
      changes: [],
      deps: [],
      clips: item.clips,
      foreignClass: null,
      index,
    };
    const listed =
      kind && item.status === "ok" ? sourceKeys(kind).has(key) : false;
    if (!kind || item.status !== "ok" || !listed) {
      return {
        ...base,
        title: kind ? kindTitle(kind.id) : item.ref.kind,
        ...(item.ref.key ? { subtitle: `#${item.ref.key}` } : {}),
        ...(item.issue ? { issue: item.issue } : {}),
        state:
          !kind || item.status === "unsupported" ? "unsupported" : "invalid",
        selectable: false,
        defaultSelected: false,
      };
    }
    const data = rowData(
      { source, bundleData },
      { kind: kind.id, origin: item.origin, ref },
    );
    const detached =
      isMonsterPanelPresentation(kind.id) &&
      !unpacked.data.has(refId({ kind: "monster.buffPanel", key }));
    const label = kind.describe(
      detached && targetKeys(kind).has(key) ? target : source,
      key,
      data,
    );
    let state: RowState = "new";
    let changes: string[] = [];
    if (targetKeys(kind).has(key)) {
      // Where the player put it is not a difference: the layout items own that.
      const current = withoutPlacement(kind, kind.extract(drawnTarget, key));
      const incoming = withoutPlacement(kind, data);
      if (
        !changedLayouts.has(item.origin) &&
        canonical(current) === canonical(incoming)
      )
        state = "same";
      else {
        state = "differs";
        changes = changedFields(current, incoming);
      }
    }
    const skillClass =
      kind.id === "skill.cd" ? skillClassKey(Number(key)) : null;
    return {
      ...base,
      title: label.title,
      ...(label.subtitle ? { subtitle: label.subtitle } : {}),
      state,
      changes,
      foreignClass:
        skillClass && skillClass !== targetClass ? className(skillClass) : null,
      selectable: true,
      defaultSelected: defaultSelection(options.mode, kind.category, state),
    };
  });

  for (const row of rows) {
    if (!row.selectable) continue;
    const kind = kindOf(row.kind)!;
    row.deps = (kind.deps?.(source, row.ref.key) ?? []).flatMap((dep) => {
      const origin = originByRef.get(refId(dep));
      return origin && origin !== row.origin ? [origin] : [];
    });
  }

  return {
    mode: options.mode,
    rows,
    byOrigin: new Map(rows.map((row) => [row.origin, row])),
    source,
    bundleData,
    placement,
    pinned: options.pinned,
    target,
    assets: new Map(unpacked.bundle.assets.map((asset) => [asset.id, asset])),
    fonts: unpacked.bundle.fonts,
    meta: unpacked.bundle.meta,
  };
}

/** Origins selected by default. */
export function defaultSelectionOf(plan: ImportPlan): Set<string> {
  return new Set(
    plan.rows.filter((row) => row.defaultSelected).map((row) => row.origin),
  );
}

/**
 * The rows to apply for `selected`: the selected rows plus the dependencies
 * the target lacks (`auto`), in apply order.
 */
export function resolveSelection(
  plan: ImportPlan,
  selected: ReadonlySet<string>,
): { rows: PlanRow[]; auto: Set<string> } {
  const chosen = new Map<string, PlanRow>();
  const auto = new Set<string>();
  const targetMembers = indexMonsterBuffs(
    plan.target.monster.monsterBuffPanels,
  );
  const sourceMembers = indexMonsterBuffs(
    plan.source.monster.monsterBuffPanels,
  );
  const visit = (origin: string, isDep: boolean) => {
    const row = plan.byOrigin.get(origin);
    if (!row || !row.selectable || chosen.has(origin)) return;
    if (isDep && row.state !== "new") {
      // A pin or a voice binding alone does not put a buff in a panel.
      const missingMember =
        row.kind === "monster.buff" &&
        sourceMembers.has(Number(row.ref.key)) &&
        !targetMembers.has(Number(row.ref.key));
      const freshDefault =
        plan.mode === "new" && isMonsterPanelPresentation(row.kind);
      if (!missingMember && !freshDefault) return;
    }
    chosen.set(origin, row);
    if (isDep && !selected.has(origin)) auto.add(origin);
    for (const dep of row.deps) visit(dep, true);
  };
  for (const origin of selected) visit(origin, false);
  const rows = [...chosen.values()].sort(
    (a, b) => kindOrder(a.kind) - kindOrder(b.kind) || a.index - b.index,
  );
  return { rows, auto };
}

/** Conflicts are against the original target, before new buffs land in its default panel. */
export function monsterPanelConflicts(
  plan: ImportPlan,
  rows: readonly PlanRow[],
) {
  const conflicts: {
    key: string;
    buffId: number;
    name: string;
    from: string;
    to: string;
  }[] = [];
  if (plan.mode !== "merge") return conflicts;
  const members = indexMonsterBuffs(plan.target.monster.monsterBuffPanels);
  for (const row of rows) {
    if (row.kind !== "monster.buffPanel") continue;
    const data = rowData(plan, row) as { members: number[] };
    for (const buffId of data.members) {
      const owner = members.get(buffId)?.panel;
      if (owner && owner.id !== row.ref.key)
        conflicts.push({
          key: JSON.stringify([buffId, owner.id, row.ref.key]),
          buffId,
          name: buffName(plan.source, buffId, plan.source.globals.buffAliases),
          from: owner.name,
          to: row.title,
        });
    }
  }
  return conflicts;
}
