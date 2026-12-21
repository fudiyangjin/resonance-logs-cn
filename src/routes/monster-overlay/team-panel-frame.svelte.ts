/**
 * @file The game window the teammate CD grid lines up with.
 *
 * It is the one the current loadout's HUD layout is lined up with (recorded
 * by edit mode), so the grid follows a resized game window exactly when the
 * other panels do: the editor's "game window changed" prompt. Nothing polls
 * the game window. Before edit mode has ever recorded a frame, the game
 * window is read when the grid is needed, until it is found; without one
 * the grid is not drawn.
 */

import { commands } from "$lib/bindings";
import {
  frameOn,
  storedLayoutFrame,
  type FrameMonitor,
} from "$lib/hud-layout/local-frame";
import { gameRectOnMonitor, type LayoutRect } from "$lib/hud-layout/transform";
import { SETTINGS } from "$lib/settings-store";
import { hudViewport } from "../hud-overlay/hud-viewport.svelte";

type Context = { monitor: FrameMonitor; loadoutId: string };
/** A fallback is only valid for the loadout and monitor that requested it. */
let fallback = $state.raw<(Context & { game: LayoutRect }) | null>(null);
let loading: Context | null = null;

function current(context: Context) {
  return (
    context.monitor === hudViewport.monitor &&
    context.loadoutId === SETTINGS.loadouts.state.activeId
  );
}

/** The game window the grid is drawn against; `null` when unknown. */
export function teamPanelGame(): LayoutRect | null {
  return (
    storedLayoutFrame()?.game ??
    (fallback && current(fallback) ? fallback.game : null)
  );
}

/**
 * Reads the game window while no frame is stored and none was found yet, on
 * the HUD's own monitor (as edit mode does). Called when the grid is needed
 * (a team, or edit mode), so a game started after the HUD is still found.
 * The monitor is read first, so a caller's effect runs again once the HUD
 * knows it.
 */
export async function loadTeamPanelGame(): Promise<void> {
  const monitor = hudViewport.monitor;
  if (!monitor || teamPanelGame() || (loading && current(loading))) return;
  const request = { monitor, loadoutId: SETTINGS.loadouts.state.activeId };
  loading = request;
  try {
    const rect = await commands.gameWindowRect();
    if (
      !rect ||
      loading !== request ||
      !current(request) ||
      storedLayoutFrame()
    )
      return;
    const game = frameOn(monitor, gameRectOnMonitor(rect, monitor))?.game;
    if (game) fallback = { ...request, game };
  } finally {
    if (loading === request) loading = null;
  }
}
