/**
 * @file Applying a plan: the chosen items, read from the (remapped) source,
 * written into a copy of the target. Pure; `commit.svelte.ts` stores it.
 */
import { clone, keyIndex, pickFields } from "./kind";
import { OrderBook } from "./order-book";
import {
  monsterPanelConflicts,
  rowData,
  type ImportPlan,
  type PlanRow,
} from "./plan";
import { normalizeProfileSet } from "./profile-set";
import { kindOf } from "./registry";
import { refId, type ApplyCtx, type ProfileSet } from "./types";
import { importBinding, mapPhraseBindings } from "./voice";

export type ApplyOptions = {
  trace?: import("./import-history").ImportWrites;
  adoptedMonsterBuffs?: ReadonlySet<string> | undefined;
  /** Play the author's custom audio (all clips) instead of the player's voice. */
  useAuthorAudio: boolean;
  /** Clip id -> local phrase id, for clips already imported. */
  clipPhraseIds: ReadonlyMap<string, string> | null;
  resolveFontId: ApplyCtx["resolveFontId"];
  /** Phrases this machine has: a binding to one of them (an old loadout file
   * restored here) keeps it; any other phrase binding reads the name. */
  localPhrases?: ReadonlySet<string>;
};

export function applyPlan(
  plan: ImportPlan,
  rows: readonly PlanRow[],
  options: ApplyOptions,
): ProfileSet {
  const draft = clone(plan.target);
  if (plan.mode === "new") {
    draft.name =
      plan.meta.loadoutName?.trim() || plan.meta.title.trim() || draft.name;
    draft.skill.selectedClass = plan.source.skill.selectedClass;
    // A spec binds one loadout; the player binds the new one if they want.
    draft.linkedTalentStageCfgId = null;
  }
  const ctx: ApplyCtx = {
    mode: plan.mode,
    keptMonsterBuffs: new Set(
      monsterPanelConflicts(plan, rows)
        .filter((c) => !options.adoptedMonsterBuffs?.has(c.key))
        .map((c) => c.buffId),
    ),
    orders: new OrderBook(),
    resolveFontId: options.resolveFontId,
    importing: new Set(
      rows.filter((row) => row.selectable).map((row) => refId(row.ref)),
    ),
  };
  const clips = options.useAuthorAudio ? options.clipPhraseIds : null;
  const localPhrases = options.localPhrases ?? new Set<string>();
  const had = keyIndex(plan.target);
  for (const row of rows) {
    const kind = kindOf(row.kind);
    if (!kind || !row.selectable) continue;
    const key = row.ref.key;
    let data = mapPhraseBindings(rowData(plan, row), (binding) =>
      importBinding(binding, plan.assets, clips, localPhrases),
    );
    // Placement belongs to the layout items: what the player has stays put.
    if (kind.placement && had(kind).has(key)) {
      data = {
        ...(data as Record<string, unknown>),
        ...pickFields(kind.extract(draft, key), kind.placement),
      };
    }
    const apply = (set: ProfileSet) => kind.apply(set, key, data, ctx);
    if (options.trace) options.trace.apply(draft, row, apply);
    else apply(draft);
  }
  return normalizeProfileSet(draft);
}

/** Rows `result` did not take (in full): their list was full, e.g. monitored
 * skills, CD regions, composites or coverage entries. */
export function unappliedRows(
  plan: ImportPlan,
  rows: readonly PlanRow[],
  result: ProfileSet,
): PlanRow[] {
  const keys = keyIndex(result);
  return rows.filter((row) => {
    const kind = kindOf(row.kind);
    if (!kind || !row.selectable) return false;
    const key = row.ref.key;
    if (!keys(kind).has(key)) return true;
    return kind.applied
      ? !kind.applied(result, key, rowData(plan, row))
      : false;
  });
}

/**
 * Whether applying `rows` writes positions or sizes that were moved onto
 * this machine's screen: a layout item, a block carrying them, or a
 * container the target does not have yet (one it has keeps the player's).
 */
export function writesMovedPlacement(
  plan: ImportPlan,
  moved: ReadonlySet<string>,
  rows: readonly PlanRow[],
): boolean {
  if (moved.size === 0) return false;
  const had = keyIndex(plan.target);
  return rows.some((row) => {
    const kind = kindOf(row.kind);
    if (!kind || !row.selectable || !moved.has(row.origin)) return false;
    return !kind.placement || !had(kind).has(row.ref.key);
  });
}

/** Number of voice events the rows bind. */
export function countVoiceBindings(
  plan: ImportPlan,
  rows: readonly PlanRow[],
): number {
  let count = 0;
  for (const row of rows) {
    const kind = kindOf(row.kind);
    if (!kind) continue;
    mapPhraseBindings(rowData(plan, row), (binding) => {
      count += 1;
      return binding;
    });
  }
  return count;
}
