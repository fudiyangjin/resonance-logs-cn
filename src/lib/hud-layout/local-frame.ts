/**
 * @file This machine's layout frame: the game window the HUD's panels are
 * lined up with.
 *
 * Taken when the player finishes editing the layout (or follows / ignores a
 * game window change), not when sharing: by then the game window may have
 * been resized since the panels were placed. It also keeps the shown panels'
 * boxes from then, which say what is packed together. Shares carry it so an
 * import can adapt the author's positions to the importer's frame.
 *
 * Without the game window there is no frame: editing with the game closed
 * keeps the window recorded before (or records none), and a share or import
 * with no known window takes positions as they are written.
 */
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import {
  getCurrentWindow,
  availableMonitors,
  primaryMonitor,
  monitorFromPoint,
  type Monitor,
} from "@tauri-apps/api/window";
import { commands } from "$lib/bindings";
import { HUD_OVERLAY_LABEL } from "$lib/hud-overlay";
import { SETTINGS } from "$lib/settings-store";
import { localLayout, saveLocalLayout } from "./layouts.svelte";
import { displayId } from "./displays";
import {
  centreOnCanvas,
  frameTransform,
  gameRectOnMonitor,
  type FramePanel,
  type LayoutFrame,
  type LayoutRect,
  type LayoutTransform,
  type StoredLayoutFrame,
} from "./transform";

export function storedLayoutFrame(
  loadoutId?: string,
): StoredLayoutFrame | null {
  return localLayout(loadoutId).frame ?? null;
}

/** `null` forgets it, as before the layout was first lined up. */
export function rememberLayoutFrame(
  frame: StoredLayoutFrame | null,
  loadoutId?: string,
): void {
  saveLocalLayout(
    { ...localLayout(loadoutId), frame: frame && { ...frame } },
    loadoutId,
  );
}

/** A monitor in physical px, as the HUD viewport keeps it. `scale`: physical
 * px per canvas px. */
export type FrameMonitor = {
  key: string;
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
};

/**
 * `monitor` with the page's own pixel ratio as its scale. That ratio is what
 * the webview renders canvas px at; Tauri's `scaleFactor` is the monitor's
 * DPI alone and misses what WebView2 adds on top (Windows' text size).
 * Exact for the monitor this window is on; when the HUD moves to a monitor of
 * another DPI, the ratio changes as it lands there and the HUD reads it again.
 */
export function pageMonitor(
  monitor: Monitor,
  ratio = window.devicePixelRatio,
): FrameMonitor {
  return {
    key: `${monitor.position.x},${monitor.position.y}`,
    x: monitor.position.x,
    y: monitor.position.y,
    width: monitor.size.width,
    height: monitor.size.height,
    scale: ratio > 0 ? ratio : 1,
  };
}

/** The frame of `monitor` and the game window on it; `null` without a game
 * window whose centre is on this monitor. */
export function frameOn(
  monitor: FrameMonitor,
  game: LayoutRect | null,
  panels: readonly FramePanel[] = [],
): StoredLayoutFrame | null {
  const width = monitor.width / monitor.scale;
  const height = monitor.height / monitor.scale;
  if (!game || !centreOnCanvas(game, width, height)) return null;
  return { monitorKey: monitor.key, width, height, game, panels, unit: "page" };
}

/**
 * The HUD's monitor and the game window on it, as they are now, read from
 * another window (sharing, importing); `null` while the game window is not
 * found there. The HUD itself uses its viewport's monitor.
 */
export async function currentLayoutFrame(
  loadoutId = SETTINGS.loadouts.state.activeId,
): Promise<StoredLayoutFrame | null> {
  // The visible HUD can only supply a fallback for its own loadout.
  if (loadoutId !== SETTINGS.loadouts.state.activeId) return null;
  try {
    const hud = await WebviewWindow.getByLabel(HUD_OVERLAY_LABEL);
    if (!hud) return null;
    await SETTINGS.hudDisplayLayout.start();
    const { multiScreen, baseDisplayId } = localLayout(loadoutId);
    let found: Monitor | null;
    if (multiScreen && baseDisplayId) {
      // The top-left of the spanning window can even lie between screens.
      found =
        (await availableMonitors()).find(
          (m) => displayId(m) === baseDisplayId,
        ) ?? (await primaryMonitor());
    } else {
      const position = await hud.outerPosition();
      found = await monitorFromPoint(position.x, position.y);
    }
    if (!found) return null;
    const scaleFactor = await getCurrentWindow().scaleFactor();
    // This page may sit on a monitor of another DPI: carry over what its
    // webview adds on top of its own DPI to the HUD's monitor.
    const added = window.devicePixelRatio / (scaleFactor > 0 ? scaleFactor : 1);
    const monitor = pageMonitor(found, found.scaleFactor * added);
    const rect = await commands.gameWindowRect();
    if (loadoutId !== SETTINGS.loadouts.state.activeId) return null;
    return frameOn(monitor, rect ? gameRectOnMonitor(rect, monitor) : null);
  } catch (error) {
    console.error("[hud-layout] failed to read the layout frame", error);
    return null;
  }
}

/** The frame this machine's layout is lined up with, else the current one;
 * `null` when no game window is known. */
export async function localLayoutFrame(
  loadoutId?: string,
): Promise<StoredLayoutFrame | null> {
  return storedLayoutFrame(loadoutId) ?? (await currentLayoutFrame(loadoutId));
}

/** Moving a share's layout onto this machine: both frames, and the
 * transform between them (none when either is unknown or they match). */
export type ShareRelayout = {
  from: LayoutFrame;
  to: StoredLayoutFrame;
  transform: LayoutTransform;
};

export function shareRelayout(
  from: LayoutFrame | null,
  to: StoredLayoutFrame | null,
): ShareRelayout | null {
  if (!from || !to) return null;
  const transform = frameTransform(from, to);
  return transform ? { from, to, transform } : null;
}

/** The frame a share carries: this machine's, without the monitor key. */
export function shareFrame(
  frame: StoredLayoutFrame | null,
): LayoutFrame | null {
  if (!frame) return null;
  const { width, height, game, panels = [] } = frame;
  return { width, height, game, panels };
}

/** "1920×1080": the frame's game window. */
export function frameLabel(frame: LayoutFrame): string {
  const { width, height } = frame.game;
  return `${Math.round(width)}×${Math.round(height)}`;
}
