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
import { monitorFromPoint } from "@tauri-apps/api/window";
import { commands } from "$lib/bindings";
import { HUD_OVERLAY_LABEL } from "$lib/hud-overlay";
import { SETTINGS } from "$lib/settings-store";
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

export function storedLayoutFrame(): StoredLayoutFrame | null {
  return SETTINGS.hudLayoutFrame.state.frame ?? null;
}

/** `null` forgets it, as before the layout was first lined up. */
export function rememberLayoutFrame(frame: StoredLayoutFrame | null): void {
  SETTINGS.hudLayoutFrame.state.frame = frame && { ...frame };
}

/** A monitor in physical px, as the HUD viewport keeps it. */
export type FrameMonitor = {
  key: string;
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
};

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
  return { monitorKey: monitor.key, width, height, game, panels };
}

/** The HUD's monitor and the game window on it, as they are now; `null`
 * while the game window is not found there. */
export async function currentLayoutFrame(): Promise<StoredLayoutFrame | null> {
  try {
    const hud = await WebviewWindow.getByLabel(HUD_OVERLAY_LABEL);
    if (!hud) return null;
    const position = await hud.outerPosition();
    const found = await monitorFromPoint(position.x, position.y);
    if (!found) return null;
    const monitor: FrameMonitor = {
      key: `${found.position.x},${found.position.y}`,
      x: found.position.x,
      y: found.position.y,
      width: found.size.width,
      height: found.size.height,
      scale: found.scaleFactor > 0 ? found.scaleFactor : 1,
    };
    const rect = await commands.gameWindowRect();
    return frameOn(monitor, rect ? gameRectOnMonitor(rect, monitor) : null);
  } catch (error) {
    console.error("[hud-layout] failed to read the layout frame", error);
    return null;
  }
}

/** The frame this machine's layout is lined up with, else the current one;
 * `null` when no game window is known. */
export async function localLayoutFrame(): Promise<StoredLayoutFrame | null> {
  return storedLayoutFrame() ?? (await currentLayoutFrame());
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
