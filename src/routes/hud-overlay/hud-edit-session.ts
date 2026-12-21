/** A single snapshot for "Revert this edit". Only layout belongs to the session. */
import { SETTINGS, deepCloneSettings, type Loadout } from "$lib/settings-store";
import {
  layoutOwner,
  localLayout,
  pruneCompositeLayouts,
  saveLocalLayout,
} from "$lib/hud-layout/layouts.svelte";
import { currentGroups, reconcileGroups } from "$lib/hud-layout/groups";
import { buffCompositeIds } from "$lib/buff-composites";
import type { LoadoutLayout, LocalLayout } from "$lib/hud-layout/model";

type Session = {
  id: Loadout["id"];
  monitorKey: string | null;
  groups: ReturnType<typeof currentGroups>;
  layout: LoadoutLayout;
  local: LocalLayout;
  starterPlaceholder: boolean;
};
let session: Session | null = null;
export function beginHudEditSession(monitorKey: string | null) {
  const owner = layoutOwner();
  session = owner
    ? deepCloneSettings({
        id: owner.id,
        groups: currentGroups(owner),
        monitorKey,
        layout: SETTINGS.loadouts.state.layoutsById[owner.id] ?? { panels: {} },
        local: localLayout(owner.id),
        starterPlaceholder: owner.starterPlaceholder,
      })
    : null;
}
export function endHudEditSession() {
  session = null;
}
export function revertHudEditSession(): string | null {
  const owner = layoutOwner();
  if (!session || owner?.id !== session.id) return null;
  const { id, layout, local, monitorKey, starterPlaceholder } =
    deepCloneSettings(session);
  // Content can change in the settings window while the HUD stays open.
  const snapshot = [
    { owner, panels: layout.panels, placements: local.placements },
  ];
  reconcileGroups(owner, session.groups, currentGroups(owner), snapshot);
  pruneCompositeLayouts(
    buffCompositeIds(SETTINGS.skillMonitor.state.buffComposites),
    snapshot,
  );
  SETTINGS.loadouts.state.layoutsById[id] = layout;
  saveLocalLayout(local, id);
  owner.starterPlaceholder = starterPlaceholder;
  return monitorKey;
}
