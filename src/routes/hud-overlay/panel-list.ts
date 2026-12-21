/** Membership is a property of the loadout. DOM registration is only for measuring. */
import { gameLayoutTargets } from "../game-overlay/game-layout-targets";
import { monsterLayoutTargets } from "../monster-overlay/monster-layout.svelte";
import { damageLayoutTargets } from "../damage-overlay/damage-layout";
import { minimapLayoutTargets } from "../minimap-overlay/minimap-state.svelte";
import {
  commitLayout,
  layoutOwner,
  localLayout,
  readPanel,
  saveLocalLayout,
} from "$lib/hud-layout/layouts.svelte";
import { panelKey, type LayoutEdit } from "$lib/hud-layout/model";
import { onScreen, type HudScreen } from "$lib/hud-layout/displays";
import type { LayoutTransform } from "$lib/hud-layout/transform";
import type { HudLayoutTarget } from "./layout-target";
import { panelPlacement } from "./hud-placement";
import { roundPoint, type Point } from "./hud-geometry";

export function listPanels(): HudLayoutTarget[] {
  return [
    ...gameLayoutTargets(),
    ...monsterLayoutTargets(),
    ...damageLayoutTargets(),
    ...minimapLayoutTargets(),
  ];
}
export type MoveMember = {
  position: Point;
  secondary: boolean;
  anchor: HudLayoutTarget["anchor"];
};
export function membersOnScreen(screen: HudScreen) {
  const members = new Map<string, MoveMember>();
  for (const target of listPanels()) {
    const { screen: actual, position, secondary } = panelPlacement(target);
    if (actual !== screen || (target.attached && !secondary)) continue;
    members.set(target.id, {
      position: { ...position },
      secondary,
      anchor: target.anchor,
    });
  }
  return members;
}

export function moveMembers(
  loadoutId: string,
  screen: HudScreen,
  members: ReadonlyMap<string, MoveMember>,
  delta: Point,
) {
  const owner = layoutOwner();
  if (!owner || owner.id !== loadoutId) return;
  const offset = roundPoint(delta);
  if (!offset.x && !offset.y) return;
  const edits: LayoutEdit[] = [];
  const local = localLayout(loadoutId);
  let placements = local.placements;
  for (const [id, member] of members) {
    // Auto-stacked sections move through their virtual parent.
    if (
      id.startsWith("game:resource:") &&
      !member.secondary &&
      !readPanel(id).position
    )
      continue;
    const start = onScreen(screen, member.position);
    const position = roundPoint({
      x: start.x + offset.x,
      y: start.y + offset.y,
    });
    if (member.secondary) {
      if (placements === local.placements) placements = { ...placements };
      placements[panelKey(owner, id)] = { displayId: screen.id, ...position };
    } else edits.push({ id, patch: { position } });
  }
  if (placements !== local.placements) {
    saveLocalLayout({ ...local, placements }, loadoutId);
    if (owner.starterPlaceholder) owner.starterPlaceholder = false;
  }
  commitLayout(loadoutId, edits);
}

/** Keep the placement in sharing coordinates even for a temporarily detached screen. */
export function followWindow(transform: LayoutTransform) {
  const owner = layoutOwner();
  if (!owner) return;
  const changes: LayoutEdit[] = [];
  for (const target of listPanels()) {
    if (target.attached) continue;
    const { id, size } = target;
    const section = id.startsWith("game:resource:") ? readPanel(id) : null;
    const patch: NonNullable<LayoutEdit["patch"]> = {};
    if (!section || section.position)
      patch.position = transform.point(target.position);
    if (
      transform.resizes &&
      size &&
      (!section || section.scale !== undefined)
    ) {
      if (size.kind === "scale") patch.scale = transform.scale(size.value);
      else patch.iconSize = transform.icon(size.value);
    }
    changes.push({ id, patch });
  }
  commitLayout(owner.id, changes);
}
