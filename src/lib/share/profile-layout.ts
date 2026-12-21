/** Adapt a loadout's live layout only when crossing a file or share boundary. */
import { SETTINGS, type Loadout } from "../settings-store";
import {
  panelId,
  panelKey,
  samePanel,
  type LayoutEdit,
  type PanelLayout,
  type Panels,
} from "../hud-layout/model";
import { commitLayout, layoutOwner } from "../hud-layout/layouts.svelte";
import {
  extractPanels,
  withPanels,
  type LayoutProfiles,
} from "../hud-layout/legacy-geometry";

export function composeProfiles<T extends LayoutProfiles>(
  loadout: Loadout,
  set: T,
): T {
  const panels: Panels = {};
  for (const [key, panel] of Object.entries(
    SETTINGS.loadouts.state.layoutsById[loadout.id]?.panels ?? {},
  )) {
    const id = panelId(loadout, key);
    if (id) panels[id] = panel;
  }
  return withPanels(set, panels);
}
export function writeProfileLayout(
  loadout: Loadout,
  set: LayoutProfiles,
  before?: LayoutProfiles | null,
) {
  const current = layoutOwner(loadout.id);
  if (!current) return;
  const prior = before ? extractPanels(before) : {};
  const next = extractPanels(set);
  const changes: LayoutEdit[] = [];
  // Undo can remove a sparse override. Permanent group removal is handled
  // by the profile lifecycle, and hiding the catch-all keeps its placement.
  for (const id of Object.keys(prior))
    if (!(id in next) && /^game:(resource|buff|category):/.test(id))
      next[id] = {};
  for (const [id, b] of Object.entries(next)) {
    const a = prior[id] ?? {};
    if (samePanel(a, b)) continue;
    if (panelKey(loadout, id) !== panelKey(current, id)) continue;
    const patch: PanelLayout = {};
    if (a.position?.x !== b.position?.x || a.position?.y !== b.position?.y)
      patch.position = b.position;
    if (a.nudge?.x !== b.nudge?.x || a.nudge?.y !== b.nudge?.y)
      patch.nudge = b.nudge;
    for (const field of ["scale", "iconSize", "width"] as const)
      if (a[field] !== b[field]) patch[field] = b[field];
    changes.push({ id, patch });
  }
  commitLayout(loadout.id, changes);
}
