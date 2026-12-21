/** Loadout-owned HUD geometry. Callers supply stable target ids. */
import { SETTINGS, deepCloneSettings, type Loadout } from "../settings-store";
import type { HudDomain } from "../hud-domain";
import {
  applyEdits,
  emptyLocalLayout,
  orphanedCompositePanel,
  panelId,
  panelKey,
  rekeyPanels,
  type LocalLayout,
  type PanelLayout,
  type Panels,
  type LayoutEdit,
} from "./model";

export type { PanelLayout } from "./model";
function state() {
  return SETTINGS.loadouts.state;
}
// Reuse the active index during a render. Always read the reactive slot
// again so replacing or reordering loadouts invalidates the lookup.
let activeIndex = 0;
export function layoutOwner(loadoutId?: string) {
  const loadouts = state();
  const id = loadoutId ?? loadouts.activeId;
  const current = loadouts.items[activeIndex];
  if (current?.id === id) return current;
  const index = loadouts.items.findIndex((l) => l.id === id);
  if (index < 0) return loadoutId === undefined ? loadouts.items[0] : undefined;
  if (id === loadouts.activeId) activeIndex = index;
  return loadouts.items[index];
}
export function localLayout(loadoutId = state().activeId): LocalLayout {
  return (
    SETTINGS.hudDisplayLayout.state.byLoadout[loadoutId] ?? emptyLocalLayout()
  );
}
export function saveLocalLayout(
  local: LocalLayout,
  loadoutId = state().activeId,
) {
  if (loadoutId) SETTINGS.hudDisplayLayout.state.byLoadout[loadoutId] = local;
}
export function panelStorageKey(id: string): string {
  const loadout = layoutOwner();
  return loadout ? panelKey(loadout, id) : id;
}
export function readPanel(id: string, loadoutId?: string): PanelLayout {
  const loadout = layoutOwner(loadoutId);
  return loadout
    ? (state().layoutsById[loadout.id]?.panels[panelKey(loadout, id)] ?? {})
    : {};
}
export function commitLayout(
  loadoutId: string,
  changes: readonly LayoutEdit[],
) {
  const loadout = layoutOwner(loadoutId);
  if (!loadout) return;
  const layouts = state().layoutsById;
  const panels = layouts[loadoutId]?.panels ?? {};
  const next = applyEdits(loadout, panels, changes);
  if (next === panels) return;
  layouts[loadoutId] = { panels: next };
  if (loadout.starterPlaceholder) loadout.starterPlaceholder = false;
}
export function patchPanel(
  id: string,
  patch: PanelLayout,
  loadoutId = state().activeId,
) {
  commitLayout(loadoutId, [{ id, patch }]);
}
/** Capture both owners before a debounced input can outlive its component. */
export function panelFieldControl<K extends "width" | "iconSize">(
  id: string,
  field: K,
) {
  const loadoutId = state().activeId;
  const key = panelStorageKey(id);
  return {
    key: loadoutId + "/" + key,
    onchange(value: PanelLayout[K]) {
      const owner = layoutOwner(loadoutId);
      if (owner && panelKey(owner, id) === key)
        patchPanel(id, { [field]: value }, loadoutId);
    },
  };
}
export function clearPanel(id: string) {
  commitLayout(state().activeId, [{ id, patch: null }]);
}
export type LayoutRecord = {
  owner: Loadout | null;
  panels: Panels;
  placements: LocalLayout["placements"];
};

/** Deletion and undo must cover the same keys, even before first binding. */
export function* layoutRecords(): Generator<LayoutRecord> {
  const { items, layoutsById, pendingLayouts = {} } = state();
  const { byLoadout, pendingPlacements = {} } = SETTINGS.hudDisplayLayout.state;
  for (const owner of items) {
    yield {
      owner,
      panels: layoutsById[owner.id]?.panels ?? {},
      placements: byLoadout[owner.id]?.placements ?? {},
    };
  }
  for (const key of Object.keys({ ...pendingLayouts, ...pendingPlacements })) {
    yield {
      owner: null,
      panels: pendingLayouts[key] ?? {},
      placements: pendingPlacements[key] ?? {},
    };
  }
}

function forgetLayoutKeys(
  match: (key: string) => boolean,
  records: Iterable<LayoutRecord> = layoutRecords(),
) {
  for (const { panels, placements } of records) {
    for (const key of Object.keys(panels)) if (match(key)) delete panels[key];
    for (const key of Object.keys(placements))
      if (match(key)) delete placements[key];
  }
}
export function forgetProfileLayouts(layer: HudDomain, profileId: string) {
  const prefix = encodeURIComponent(profileId) + "/" + layer + ":";
  forgetLayoutKeys((k) => k.startsWith(prefix));
  const pending = layer + ":" + profileId;
  delete state().pendingLayouts?.[pending];
  delete SETTINGS.hudDisplayLayout.state.pendingPlacements?.[pending];
}
export function pruneCompositeLayouts(
  known: ReadonlySet<number>,
  records?: Iterable<LayoutRecord>,
) {
  forgetLayoutKeys((key) => orphanedCompositePanel(key, known), records);
}
export function resetLayer(layer: HudDomain, what: "position" | "size") {
  const owner = layoutOwner();
  if (!owner) return;
  const changes: LayoutEdit[] = [];
  for (const key of Object.keys(state().layoutsById[owner.id]?.panels ?? {})) {
    const id = panelId(owner, key);
    if (id?.startsWith(layer + ":"))
      changes.push({
        id,
        patch:
          what === "position"
            ? { position: undefined, nudge: undefined }
            : { scale: undefined, width: undefined, iconSize: undefined },
      });
  }
  commitLayout(owner.id, changes);
}
export function initializeLayout(loadout: Loadout, source?: Loadout) {
  const layouts = state().layoutsById;
  const panels = source
    ? rekeyPanels(layouts[source.id]?.panels ?? {}, source, loadout)
    : {};
  layouts[loadout.id] = { panels: deepCloneSettings(panels) };
  const local = source
    ? deepCloneSettings(localLayout(source.id))
    : emptyLocalLayout();
  if (source) local.placements = rekeyPanels(local.placements, source, loadout);
  saveLocalLayout(local, loadout.id);
}
export function copyLayer(from: Loadout, to: Loadout, layer: HudDomain) {
  const panels = state().layoutsById[to.id]?.panels;
  if (panels)
    Object.assign(
      panels,
      deepCloneSettings(rekeyPanels(panels, from, to, layer)),
    );
  const local = localLayout(to.id);
  Object.assign(
    local.placements,
    deepCloneSettings(rekeyPanels(local.placements, from, to, layer)),
  );
}
export function removeLayout(id: string) {
  delete state().layoutsById[id];
  delete SETTINGS.hudDisplayLayout.state.byLoadout[id];
}
