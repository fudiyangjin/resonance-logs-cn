/** Pure keys and storage values. UI target ids never contain a loadout id. */
import type { Loadout, Point } from "../settings-store";
import type { HudDomain } from "../hud-domain";
import type { StoredLayoutFrame } from "./transform";
import {
  ICON_SIZE_MIN,
  ICON_SIZE_MAX,
  SCALE_MIN,
  SCALE_MAX,
} from "./transform";
import type { HudDisplayPreferences } from "./displays";

export type PanelLayout = {
  position?: Point | undefined;
  scale?: number | undefined;
  iconSize?: number | undefined;
  width?: number | undefined;
  nudge?: Point | undefined;
};
export type Panels = Record<string, PanelLayout>;
export type LoadoutLayout = { panels: Panels };
export type LocalLayout = HudDisplayPreferences & {
  frame?: StoredLayoutFrame | null;
};
export type DeviceLayouts = {
  byLoadout: Record<string, LocalLayout>;
  pendingPlacements?: Record<string, HudDisplayPreferences["placements"]>;
};
export function emptyLocalLayout(): LocalLayout {
  return { multiScreen: false, baseDisplayId: null, placements: {} };
}

export function compositePanelId(key: string): number | undefined {
  const match = /\/game:buff:(-\d+)$/.exec(key);
  return match ? Number(match[1]) : undefined;
}

/** Only permanent composite deletion retires a buff's stored geometry. */
export function orphanedCompositePanel(
  key: string,
  known: ReadonlySet<number>,
): boolean {
  const id = compositePanelId(key);
  return id !== undefined && !known.has(id);
}

function dynamicOwner(loadout: Loadout, id: string): string | null {
  if (id.startsWith("damage:")) return loadout.damageProfileId;
  if (id.startsWith("monster:buff:")) return loadout.monsterProfileId;
  if (/^game:(skillCd|customPanel|buffGroup|resource|buff|category):/.test(id))
    return loadout.skillProfileId;
  return null;
}

/** A new subprofile can reuse a group id. Only its dynamic panels change keys. */
export function panelKey(loadout: Loadout, id: string): string {
  const owner = dynamicOwner(loadout, id);
  return owner ? encodeURIComponent(owner) + "/" + id : id;
}
export function panelId(loadout: Loadout, key: string): string | null {
  const id = key.slice(key.indexOf("/") + 1);
  return panelKey(loadout, id) === key ? id : null;
}
export function rekeyPanels<T>(
  records: Record<string, T>,
  from: Loadout,
  to: Loadout,
  layer?: HudDomain,
): Record<string, T> {
  const next: Record<string, T> = {};
  for (const [key, value] of Object.entries(records)) {
    const id = panelId(from, key);
    if (id && (!layer || id.startsWith(layer + ":")))
      next[panelKey(to, id)] = value;
  }
  return next;
}
export function normalizePanel(value: PanelLayout): PanelLayout {
  const next: PanelLayout = {};
  for (const field of ["position", "nudge"] as const) {
    const p = value[field];
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y))
      next[field] = { x: p.x, y: p.y };
  }
  for (const field of ["scale", "iconSize", "width"] as const) {
    const n = value[field];
    if (typeof n !== "number" || !Number.isFinite(n) || n <= 0) continue;
    if (field === "scale")
      next.scale = Math.min(SCALE_MAX, Math.max(SCALE_MIN, n));
    else if (field === "iconSize")
      next.iconSize = Math.min(
        ICON_SIZE_MAX,
        Math.max(ICON_SIZE_MIN, Math.round(n)),
      );
    else next.width = n;
  }
  return next;
}

export type LayoutEdit = { id: string; patch: PanelLayout | null };
export function applyEdits(
  loadout: Loadout,
  panels: Panels,
  edits: readonly LayoutEdit[],
): Panels {
  let result = panels;
  for (const { id, patch } of edits) {
    const key = panelKey(loadout, id);
    const prior = result[key];
    const next = patch ? normalizePanel({ ...prior, ...patch }) : {};
    if (samePanel(prior ?? {}, next)) continue;
    if (result === panels) result = { ...panels };
    if (Object.keys(next).length) result[key] = next;
    else delete result[key];
  }
  return result;
}
export function samePanel(a: PanelLayout, b: PanelLayout) {
  return (
    a.position?.x === b.position?.x &&
    a.position?.y === b.position?.y &&
    a.nudge?.x === b.nudge?.x &&
    a.nudge?.y === b.nudge?.y &&
    a.width === b.width &&
    a.iconSize === b.iconSize &&
    a.scale === b.scale
  );
}
