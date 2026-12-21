/** Local screen assignments never replace the portable coordinates. */
import {
  localLayout,
  panelStorageKey,
  layoutOwner,
  saveLocalLayout,
} from "$lib/hud-layout/layouts.svelte";
import { panelId } from "$lib/hud-layout/model";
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
  const stored = localLayout().placements[panelStorageKey(target.id)];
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
  const device = localLayout();
  const placements = device.placements;
  const id = panelStorageKey(target.id);
  if (screen.id !== hudViewport.layout?.baseScreen.id) {
    const saved = placements[id];
    if (saved?.displayId !== screen.id || !samePoint(saved, local)) {
      saveLocalLayout({
        ...device,
        placements: { ...placements, [id]: { displayId: screen.id, ...local } },
      });
      const owner = layoutOwner();
      if (owner?.starterPlaceholder) owner.starterPlaceholder = false;
    }
    return;
  }
  delete placements[id];
  if (!samePoint(local, target.position)) target.move(local);
}

export function resetPanel(target: HudLayoutTarget): void {
  delete localLayout().placements[panelStorageKey(target.id)];
  target.reset();
}

export function clearLayerPlacements(layer: HudDomain): void {
  const owner = layoutOwner();
  if (!owner) return;
  const placements = localLayout().placements;
  for (const id of Object.keys(placements)) {
    if (panelId(owner, id)?.startsWith(layer + ":")) delete placements[id];
  }
}
