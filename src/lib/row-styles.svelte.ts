/**
 * @file The global library of shared text-panel styles ("共享样式") and its
 * actions. A panel follows a style by `rowStyleId`. Its outer width is
 * always supplied by its loadout, including when the width is automatic.
 *
 * Everything lives in the monitoring store, so deleting a style and making
 * every panel that followed it keep its look is a single write, seen by
 * every window at once.
 */
import {
  ensureRowStyles,
  followRowStyle,
  rowStyleValues,
  type RowStyle,
  type RowStyleRef,
  type RowStyleValues,
} from "./hud-text-row";
import {
  detachRowStyles,
  mapMonsterRowStyles,
  mapSkillRowStyles,
  pickMonsterRowStyles,
  rowStyleRefsOf,
} from "./row-style-refs";
import { SETTINGS, generateProfileId } from "./settings-store";
import { updateMonsterMonitor } from "./monster-monitor-profile.svelte";
import { panelFieldControl, readPanel } from "./hud-layout/layouts.svelte";

const _rowStyles = $derived(
  ensureRowStyles(SETTINGS.skillMonitor.state.rowStyles ?? []),
);

export function rowStyles(): readonly RowStyle[] {
  return _rowStyles;
}

/** The HUD and the settings preview resolve the same effective width. */
export function panelRowStyle<T extends RowStyleValues & RowStyleRef>(
  style: T,
  layoutId: string,
): T & { rowWidth?: number | undefined } {
  const shown = followRowStyle(style, _rowStyles);
  const width = readPanel(layoutId).width;
  return width === shown.rowWidth ? shown : { ...shown, rowWidth: width };
}

export function panelWidthControl(layoutId: string) {
  return panelFieldControl(layoutId, "width");
}

function write(next: RowStyle[]): void {
  // The normalizer retains old widths for migration only.
  const cleaned = ensureRowStyles(next);
  for (const style of cleaned) delete style.rowWidth;
  SETTINGS.skillMonitor.state.rowStyles = cleaned;
}

/** A new style starting from `values`; returns its id. */
export function createRowStyle(name: string, values: RowStyleValues): string {
  const id = generateProfileId("rowstyle");
  write([..._rowStyles, { ...rowStyleValues(values), id, name: name.trim() }]);
  return id;
}

export function renameRowStyle(id: string, name: string): void {
  write(
    _rowStyles.map((style) =>
      style.id === id ? { ...style, name: name.trim() } : style,
    ),
  );
}

/** Changes the style for every panel following it. A field set to
 * `undefined` goes back to automatic. */
export function updateRowStyle(
  id: string,
  patch: Partial<RowStyleValues>,
): void {
  write(
    _rowStyles.map((style) =>
      style.id === id ? { ...style, ...patch } : style,
    ),
  );
}

/** How many panel styles, in every profile of both monitor pages, follow
 * `id`. The active monster profile counts once, from the mirror. */
export function rowStyleUseCount(id: string): number {
  const monster = SETTINGS.monsterMonitor.state;
  const ids = [
    ...SETTINGS.skillMonitor.state.profiles.flatMap((profile) =>
      rowStyleRefsOf(profile, null),
    ),
    ...rowStyleRefsOf(null, monster),
    ...monster.profiles
      .filter((profile) => profile.id !== monster.mirroredProfileId)
      .flatMap((profile) => rowStyleRefsOf(null, profile)),
  ];
  return ids.filter((ref) => ref === id).length;
}

/** Deletes the style; every panel that followed it keeps its look, on its
 * own. */
export function removeRowStyle(id: string): void {
  const detach = detachRowStyles(_rowStyles, id);
  const skill = SETTINGS.skillMonitor.state;
  skill.profiles = skill.profiles.map((profile) =>
    mapSkillRowStyles(profile, detach),
  );
  updateMonsterMonitor((state) =>
    mapMonsterRowStyles(pickMonsterRowStyles(state), detach),
  );
  const monster = SETTINGS.monsterMonitor.state;
  monster.profiles = monster.profiles.map((profile) =>
    mapMonsterRowStyles(profile, detach),
  );
  write(_rowStyles.filter((style) => style.id !== id));
}
