/** Physical desktop bounds and the single logical canvas shared by all HUD panels. */
import type { Monitor } from "@tauri-apps/api/window";
import {
  unionRects,
  type Point,
  type Rect,
} from "../../routes/hud-overlay/hud-geometry";

export type HudDisplayPreferences = {
  multiScreen: boolean;
  baseDisplayId: string | null;
  placements: Record<string, Point & { displayId: string }>;
};

export type HudScreen = {
  id: string;
  physical: Rect;
  canvas: Rect;
};

export type HudDisplayLayout = {
  screens: readonly HudScreen[];
  baseScreen: HudScreen;
  bounds: Rect;
  /** Physical pixels per canvas unit, independent of the HWND's current DPI. */
  scale: number;
  /** Browser client pixels per canvas unit. */
  zoom: number;
};

export function displayId(m: Monitor): string {
  return m.name || `${m.position.x},${m.position.y}`;
}

function physical(m: Monitor): Rect {
  return {
    left: m.position.x,
    top: m.position.y,
    width: m.size.width,
    height: m.size.height,
  };
}

export function extendedDisplays(list: Monitor[]): Monitor[] {
  const seen = new Set<string>();
  return list.filter(({ position, size }) => {
    const key = `${position.x},${position.y}`;
    if (!size.width || !size.height || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function contains(rect: Rect, x: number, y: number): boolean {
  return (
    x >= rect.left &&
    x < rect.left + rect.width &&
    y >= rect.top &&
    y < rect.top + rect.height
  );
}

export function gameDisplay(
  list: readonly Monitor[],
  game: (Point & { width: number; height: number }) | null,
): Monitor | undefined {
  if (!game) return;
  return list.find((m) =>
    contains(physical(m), game.x + game.width / 2, game.y + game.height / 2),
  );
}

export function screenAt(
  layout: HudDisplayLayout,
  point: Point,
): HudScreen | undefined {
  return layout.screens.find((s) => contains(s.canvas, point.x, point.y));
}

export function desktopBounds(list: readonly Monitor[]): Rect {
  return unionRects(list.map(physical))!;
}

export function displayLayout(
  list: readonly Monitor[],
  base: Monitor,
  dpr: number,
  windowScale: number,
): HudDisplayLayout {
  const bounds = desktopBounds(list);
  const zoom =
    list.length > 1 && windowScale > 0 ? base.scaleFactor / windowScale : 1;
  const scale = (dpr > 0 ? dpr : 1) * zoom;
  const screens = list.map((m) => ({
    id: displayId(m),
    physical: physical(m),
    canvas: {
      left: (m.position.x - bounds.left) / scale,
      top: (m.position.y - bounds.top) / scale,
      width: m.size.width / scale,
      height: m.size.height / scale,
    },
  }));
  return {
    screens,
    baseScreen: screens[list.indexOf(base)]!,
    bounds,
    scale,
    zoom,
  };
}

/** Monitor enumeration order may change without moving any screen. */
export function sameDisplayLayout(
  previous: HudDisplayLayout | null,
  next: HudDisplayLayout,
): boolean {
  return (
    previous?.baseScreen.id === next.baseScreen.id &&
    previous.scale === next.scale &&
    previous.zoom === next.zoom &&
    previous.screens.length === next.screens.length &&
    next.screens.every(({ id, physical: rect }) => {
      const old = previous.screens.find((s) => s.id === id)?.physical;
      return (
        old?.left === rect.left &&
        old.top === rect.top &&
        old.width === rect.width &&
        old.height === rect.height
      );
    })
  );
}

export function canvasRect(rect: Rect, zoom: number): Rect {
  if (zoom === 1) return rect;
  return {
    left: rect.left / zoom,
    top: rect.top / zoom,
    width: rect.width / zoom,
    height: rect.height / zoom,
  };
}

export function toCanvas(screen: HudScreen, point: Point): Point {
  return { x: screen.canvas.left + point.x, y: screen.canvas.top + point.y };
}

export function onScreen(screen: HudScreen, point: Point): Point {
  return { x: point.x - screen.canvas.left, y: point.y - screen.canvas.top };
}
