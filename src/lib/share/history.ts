/** Persistent, local undo history. Settings and active mirrors are written by
 * the same commit helpers as an import; receipts never travel in a bundle. */
import { RuneStore, saveNow } from "@tauri-store/svelte";
import { tick } from "svelte";
import {
  findLoadout,
  listLoadouts,
  removeLoadout,
} from "$lib/loadouts.svelte.js";
import {
  LOADOUT_PROFILE_FIELDS,
  loadoutsSharingProfiles,
  type LoadoutPart,
} from "$lib/loadout-lifecycle";
import {
  createDefaultMinimapConfig,
  SETTINGS,
  type Loadout,
} from "$lib/settings-store";
import { layoutRecords, localLayout } from "$lib/hud-layout/layouts.svelte";
import {
  compositePanelId,
  panelId,
  panelKey,
  samePanel,
} from "$lib/hud-layout/model";
import { pruneUnusedSkillDamageFonts } from "$lib/skill-damage-profile.svelte.js";
import { collectProfileBuffIds } from "$lib/buff-composites";
import { changedParts, writeGlobals, writeSet } from "./commit";
import {
  HISTORY_LIMIT,
  blockingImports,
  panelTarget,
  planUndo,
  referencedAdditions,
  type ImportReceipt,
  type Part,
} from "./import-history";
import {
  allShareImports,
  replaceShareImport,
  removeShareImport,
  startShareImports,
} from "./imports.svelte";
import { itemHash } from "./market";
import { readProfileSet } from "./profile-set";
import { KINDS, kindOf } from "./registry";
import { clone, keyIndex } from "./kind";
import { refId, type ItemRef, type ProfileSet } from "./types";
import { reverseChange } from "./undo-diff";

const store = new RuneStore(
  "shareImportHistory",
  {
    records: [] as ImportReceipt[],
  },
  { autoStart: false, saveOnChange: true },
);
let ready: Promise<void> | undefined;
export function startHistory() {
  return (ready ??= Promise.all([store.start(), startShareImports()])
    .then(() => {})
    .catch(async (error) => {
      await store.stop().catch(() => {});
      ready = undefined;
      throw error;
    }));
}
export function importHistory(): readonly ImportReceipt[] {
  return store.state.records;
}
const parts = Object.keys(LOADOUT_PROFILE_FIELDS) as LoadoutPart[];

function restoredHash(set: ProfileSet, loadout: Loadout) {
  // Include parkedCatchAll: hiding the grid doesn't discard local edits.
  const { globals, ...profiles } = set;
  void globals;
  // These profile names are intentionally excluded from share payloads, but
  // renaming a new subprofile must prevent deleting the whole loadout.
  const monsterName = SETTINGS.monsterMonitor.state.profiles.find(
    (p) => p.id === loadout.monsterProfileId,
  )?.name;
  const liveName = SETTINGS.monitoring.state.liveMeter.profiles.find(
    (p) => p.id === loadout.liveProfileId,
  )?.name;
  return itemHash({ profiles, monsterName, liveName });
}

/** New imports start with default device and minimap settings. Window
 * measurements are automatic and never count as edits. Older installations
 * also materialized the two default minimap rectangles during migration. */
function hasLocalLayoutEdits(loadout: Loadout) {
  const local = localLayout(loadout.id);
  if (
    local.multiScreen ||
    local.baseDisplayId ||
    Object.values(local.placements).some((p) => p.displayId)
  )
    return true;
  const panels = SETTINGS.loadouts.state.layoutsById[loadout.id]?.panels ?? {};
  const defaults = createDefaultMinimapConfig();
  for (const name of ["mapPanel", "infoPanel"] as const) {
    const panel = panels["minimap:" + name];
    if (!panel) continue;
    const { x, y, scale, width } = defaults[name];
    if (
      (panel.position && (panel.position.x !== x || panel.position.y !== y)) ||
      (panel.scale ?? scale) !== scale ||
      (panel.width ?? width) !== width
    )
      return true;
  }
  // A temporary profile switch can leave another profile's layout parked
  // here. It is absent from the currently bound portable profile set.
  return Object.entries(panels).some(
    ([key, panel]) => !panelId(loadout, key) && !samePanel(panel, {}),
  );
}

/** A monitor owns the icon in its skill profile. Deleting the underlying
 * composite can also retire icons parked under other profile bindings. */
function* otherPanelLayouts(receipt: ImportReceipt) {
  const panelRefs = new Map<string, ItemRef>();
  const composites = new Map<number, ItemRef>();
  for (const { added, ref } of receipt.entries) {
    if (!added) continue;
    const id = panelTarget(ref);
    if (id) panelRefs.set(panelKey(receipt.target, id), ref);
    if (ref.kind === "buff.composite") composites.set(Number(ref.key), ref);
  }
  if (!panelRefs.size && !composites.size) return;
  const original =
    SETTINGS.loadouts.state.layoutsById[receipt.target.id]?.panels;
  for (const { owner, panels, placements } of layoutRecords()) {
    const loadoutId = owner?.id ?? null;
    const keys = composites.size
      ? new Set([...Object.keys(panels), ...Object.keys(placements)])
      : panelRefs.keys();
    for (const key of keys) {
      const panelRef = panelRefs.get(key);
      const composite = panelRef ? undefined : compositePanelId(key);
      const ref =
        composite === undefined ? panelRef : composites.get(composite);
      if (!ref) continue;
      const panel = panels[key];
      const placement = placements[key];
      if (!placement?.displayId) {
        if (!panel || samePanel(panel, {})) continue;
        // Target geometry is already fingerprinted. Before the split
        // all consumers of a profile inherited its placement.
        if (
          panelRef &&
          (loadoutId === receipt.target.id ||
            (!receipt.fingerprintVersion &&
              samePanel(panel, original?.[key] ?? {})))
        )
          continue;
      }
      yield { ref, loadoutId, key, panel, placement };
    }
  }
}

/** Flush the related stores before the UI reports a completed operation. */
export async function persistImport() {
  await tick();
  await saveNow(
    "monitoring",
    "hudDisplayLayout",
    "skillDamageFonts",
    "shareImports",
    "shareImportHistory",
  );
}

export function saveReceipt(receipt: ImportReceipt, after: ProfileSet) {
  if (receipt.created) {
    const base = clone(after);
    for (const change of [...receipt.writes].reverse())
      reverseChange(base, change);
    receipt.createdHash = restoredHash(base, receipt.target);
  }
  const records = [receipt, ...importHistory()].slice(0, HISTORY_LIMIT);
  storeRecords(records);
}

function storeRecords(records: ImportReceipt[]) {
  store.state.records = records;
  const needed = [
    ...new Set(records.filter((r) => !r.undone).flatMap((r) => r.fonts)),
  ].sort();
  const library = SETTINGS.skillDamageFonts.state;
  if (JSON.stringify(needed) !== JSON.stringify(library.undoFontIds ?? []))
    library.undoFontIds = needed;
  pruneUnusedSkillDamageFonts();
}

function actualTarget(saved: Loadout) {
  const available = new Set<Part>(["globals"]);
  const fallback = listLoadouts()[0]!;
  const view = { ...saved };
  const sources = {
    skill: SETTINGS.skillMonitor.state.profiles,
    monster: SETTINGS.monsterMonitor.state.profiles,
    live: SETTINGS.monitoring.state.liveMeter.profiles,
    damage: SETTINGS.monitoring.state.skillDamage.profiles,
  };
  for (const part of parts) {
    const field = LOADOUT_PROFILE_FIELDS[part];
    if (sources[part].some((p) => p.id === saved[field])) available.add(part);
    else view[field] = fallback[field];
  }
  const original = findLoadout(saved.id);
  view.name = original?.name ?? saved.name;
  view.linkedTalentStageCfgId = original
    ? original.linkedTalentStageCfgId
    : saved.linkedTalentStageCfgId;
  return { view, available, original };
}

export function previewUndo(id: string, removeMoved = false) {
  const history = importHistory();
  const index = history.findIndex((r) => r.id === id && !r.undone);
  if (index < 0) return null;
  // A plain copy also prevents a mutable store proxy leaking into the draft.
  const receipt = clone(history[index]!);
  const blocked = blockingImports(receipt, history.slice(0, index));
  const { view, available, original } = actualTarget(receipt.target);
  const current = readProfileSet(view);
  if (!current) return null;
  const targets = listLoadouts();
  const layouts = [...otherPanelLayouts(receipt)];
  const movedElsewhere = new Set(layouts.map(({ ref }) => refId(ref)));
  const needsReferences =
    receipt.entries.some((e) => e.added) ||
    receipt.writes.some((w) => w.path[0] === "globals");
  const sets = (needsReferences ? targets : []).flatMap((loadout) => {
    const set =
      loadout.id === view.id &&
      parts.every(
        (p) =>
          loadout[LOADOUT_PROFILE_FIELDS[p]] ===
          view[LOADOUT_PROFILE_FIELDS[p]],
      )
        ? current
        : readProfileSet(loadout);
    return set ? [{ loadout, set }] : [];
  });
  const protectedRefs = new Set<string>();
  const linked = new Set(targets.map((l) => l.skillProfileId));
  for (const profile of SETTINGS.skillMonitor.state.profiles) {
    if (linked.has(profile.id) || profile.id === view.skillProfileId) continue;
    for (const id of collectProfileBuffIds(profile))
      if (id < 0) protectedRefs.add("buff.composite|" + id);
  }
  const makePlan = () =>
    planUndo(
      receipt,
      current,
      available,
      protectedRefs,
      removeMoved,
      original ?? null,
      movedElsewhere,
    );
  let plan = makePlan();
  while (needsReferences && receipt.entries.some((e) => e.added)) {
    const refs = referencedAdditions(receipt, sets, KINDS, plan.draft);
    const previous = protectedRefs.size;
    for (const ref of refs) protectedRefs.add(ref);
    if (previous === protectedRefs.size) break;
    plan = makePlan();
  }
  const changed = changedParts(current, plan.draft).filter((p) =>
    available.has(p),
  );
  const globalAliases = receipt.writes.filter(
    (w) => w.path[0] === "globals" && w.path[1] === "buffAliases",
  );
  const changedComposites = new Set(
    current.globals.composites
      .filter(
        (c) =>
          itemHash(c) !==
          itemHash(
            plan.draft.globals.composites.find((other) => other.id === c.id),
          ),
      )
      .map((c) => c.id),
  );
  const shared = loadoutsSharingProfiles(view, changed, targets).map(
    (l) => l.name,
  );
  // A loadout may have unbound the profile since editing its panels.
  const remaining = keyIndex(plan.draft);
  const retiredOwners = new Set(
    layouts
      .filter(({ ref }) => !remaining(kindOf(ref.kind)!).has(ref.key))
      .map(({ loadoutId }) => loadoutId),
  );
  for (const { loadout, set } of sets) {
    if (loadout.id === receipt.target.id || shared.includes(loadout.name))
      continue;
    if (retiredOwners.has(loadout.id)) {
      shared.push(loadout.name);
      continue;
    }
    if (!globalAliases.length && !changedComposites.size) continue;
    const buffIds = collectProfileBuffIds({
      ...set.skill,
      id: loadout.skillProfileId,
    });
    if (
      [...changedComposites].some((id) => buffIds.has(id)) ||
      globalAliases.some(
        (w) =>
          typeof w.path[2] === "string" &&
          current.globals.buffAliases[w.path[2]] !==
            plan.draft.globals.buffAliases[w.path[2]] &&
          (buffIds.has(Number(w.path[2])) ||
            set.monster.monsterBuffPanels.some((p) =>
              p.entries.some((e) => e.buffId === Number(w.path[2])),
            )),
      )
    )
      shared.push(loadout.name);
  }
  const removeTarget = !!(
    receipt.created &&
    original &&
    targets.length > 1 &&
    !history
      .slice(0, index)
      .some((r) => !r.undone && r.target.id === receipt.target.id) &&
    available.size === 5 &&
    parts.every(
      (p) =>
        original[LOADOUT_PROFILE_FIELDS[p]] === view[LOADOUT_PROFILE_FIELDS[p]],
    ) &&
    loadoutsSharingProfiles(view, parts, targets).length === 0 &&
    !hasLocalLayoutEdits(original) &&
    restoredHash(plan.draft, view) === receipt.createdHash &&
    !plan.keptChanges
  );
  const touched = parts.filter(
    (part) => itemHash(current[part]) !== itemHash(plan.draft[part]),
  );
  const token = itemHash({
    writes: receipt.id,
    blocked,
    shared,
    removeTarget,
    kept: plan.kept,
    moved: plan.moved,
    layouts,
    keptChanges: plan.keptChanges,
    // Reconfirm if the scope of any changes has changed since preview.
    changed: touched.map((p) => [p, itemHash(current[p])]),
    globals: itemHash(current.globals),
  });
  const keepCurrent =
    !removeTarget &&
    !touched.length &&
    itemHash(current.globals) === itemHash(plan.draft.globals);
  return {
    ...plan,
    token,
    receipt,
    view,
    changed,
    blocked,
    shared,
    removeTarget,
    keepCurrent,
    confirm: !!(
      keepCurrent ||
      shared.length ||
      plan.keptChanges ||
      plan.moved.length ||
      removeTarget
    ),
  };
}

function restoreTracking(receipt: ImportReceipt) {
  if (!receipt.listing) return;
  const { id } = receipt.listing;
  const target = receipt.target.id;
  const current = allShareImports().find(
    (r) => r.listingId === id && r.loadoutId === target,
  );
  if (!current) return; // The player explicitly stopped tracking the share.
  const later = importHistory()
    .slice(
      0,
      importHistory().findIndex((r) => r.id === receipt.id),
    )
    .filter((r) => !r.undone && r.target.id === target && r.listing?.id === id);
  // A later independent import of this same revision survives out-of-order undo.
  const updated = {
    ...(!later.length && receipt.previous ? receipt.previous : current),
    items: { ...current.items },
    archived: current.archived ?? false,
  };
  for (const [origin, item] of Object.entries(current.items)) {
    if (!receipt.entries.some((e) => e.ref.kind + "|" + e.ref.key === item.ref))
      continue;
    if (
      later.some((r) =>
        r.entries.some((e) => e.ref.kind + "|" + e.ref.key === item.ref),
      )
    )
      continue;
    const previous = receipt.previous?.items[origin];
    if (previous) updated.items[origin] = previous;
    else delete updated.items[origin];
  }
  if (!Object.keys(updated.items).length || !findLoadout(target)) {
    removeShareImport(id, target);
    return;
  }
  updated.roots = (updated.roots ?? Object.keys(updated.items)).filter(
    (key) => updated.items[key],
  );
  replaceShareImport(updated);
}

export function undoImport(id: string, removeMoved: boolean, expected: string) {
  const preview = previewUndo(id, removeMoved);
  if (!preview || preview.blocked.length || preview.token !== expected)
    return false;
  const { draft, receipt, view, removeTarget } = preview;
  if (removeTarget) removeLoadout(receipt.target.id);
  else writeSet(view, draft);
  writeGlobals(draft.globals);
  restoreTracking(receipt);
  storeRecords(
    importHistory().map((r) => (r.id === id ? { ...r, undone: true } : r)),
  );
  return true;
}
