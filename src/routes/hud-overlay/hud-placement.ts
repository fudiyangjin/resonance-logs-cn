/** Original profile positions stay portable. Only this device knows about secondary screens. */
import { SETTINGS } from "$lib/settings-store";
import { activeProfile } from "$lib/skill-monitor-profile.svelte";
import { activeSkillDamageProfile } from "$lib/skill-damage-profile.svelte";
import type { HudDomain } from "$lib/hud-domain";
import { onScreen, toCanvas, type HudScreen } from "$lib/hud-layout/displays";
import {
  roundPoint,
  samePoint,
  translateRect,
  type Point,
  type Rect,
} from "./hud-geometry";
import type { HudLayoutTarget } from "./layout-target";
import { hudViewport } from "./hud-viewport.svelte";

function scope(layer: HudDomain): string {
  switch (layer) {
    case "game":
      return `game:${activeProfile()?.id}/`;
    case "damage":
      return `damage:${activeSkillDamageProfile()?.id}/`;
    case "monster":
      return `monster:${SETTINGS.monsterMonitor.state.mirroredProfileId}/`;
    case "minimap":
      return "minimap/";
  }
}

function key(target: HudLayoutTarget): string {
  return scope(target.layer) + target.id;
}

// A resolution or DPI change can leave the saved anchor outside its screen.
// Only check the anchor so long panels can still extend past the edge.
function anchorFits(
  { x, y }: Point,
  { width, height }: Rect,
  anchor: HudLayoutTarget["anchor"],
): boolean {
  if (x < 0 || x >= width) return false;
  // Placements are saved in whole canvas pixels, including the lower edge.
  return anchor === "bottom"
    ? y > 0 && y <= Math.round(height)
    : y >= 0 && y < height;
}

export function panelPlacement(target: HudLayoutTarget) {
  const layout = hudViewport.layout;
  if (!layout || layout.screens.length === 1) {
    return {
      screen: layout?.baseScreen,
      position: target.position,
      secondary: false,
    };
  }
  const stored = SETTINGS.hudDisplayLayout.state.placements[key(target)];
  const screen =
    stored && layout.screens.find((s) => s.id === stored.displayId);
  if (
    screen &&
    screen !== layout.baseScreen &&
    anchorFits(stored, screen.canvas, target.anchor)
  ) {
    return { screen, position: toCanvas(screen, stored), secondary: true };
  }
  return {
    screen: layout.baseScreen,
    position: toCanvas(layout.baseScreen, target.position),
    secondary: false,
  };
}

// A fractional canvas origin can shift an edge by one CSS layout unit.
// Preserve exact anchor edges for older readers and keep real content offsets.
function layoutPixel(value: number, anchor?: number): number {
  const rounded = Math.round(value * 64) / 64;
  return anchor !== undefined && Math.abs(rounded - anchor) <= 1 / 64
    ? anchor
    : rounded;
}

/** Map the measured box back to its saved, single-screen anchor for sharing. */
export function portableBox(target: HudLayoutTarget, box: Rect): Rect {
  if (!hudViewport.multiScreen) return box;
  const { position } = panelPlacement(target);
  const { x, y } = target.position;
  const local = translateRect(box, x - position.x, y - position.y);
  const height = layoutPixel(local.height);
  return {
    left: layoutPixel(local.left, x),
    top: layoutPixel(local.top, target.anchor === "bottom" ? y - height : y),
    width: layoutPixel(local.width),
    height,
  };
}

export function movePanel(
  target: HudLayoutTarget,
  position: Point,
  screen: HudScreen,
): void {
  const local = roundPoint(onScreen(screen, position));
  const placements = SETTINGS.hudDisplayLayout.state.placements;
  const id = key(target);
  if (screen.id !== hudViewport.layout?.baseScreen.id) {
    const saved = placements[id];
    if (saved?.displayId !== screen.id || !samePoint(saved, local)) {
      placements[id] = { displayId: screen.id, ...local };
    }
    return;
  }
  delete placements[id];
  if (!samePoint(local, target.position)) target.move(local);
}

export function resetPanel(target: HudLayoutTarget): void {
  delete SETTINGS.hudDisplayLayout.state.placements[key(target)];
  target.reset();
}

export function clearLayerPlacements(layer: HudDomain): void {
  const prefix = scope(layer);
  const placements = SETTINGS.hudDisplayLayout.state.placements;
  for (const id of Object.keys(placements)) {
    if (id.startsWith(prefix)) delete placements[id];
  }
}
