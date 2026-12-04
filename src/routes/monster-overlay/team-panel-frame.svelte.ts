/**
 * @file The game window the teammate CD grid lines up with.
 *
 * It is the one the HUD layout is lined up with (`hudLayoutFrame`, recorded
 * by edit mode), so the grid follows a resized game window exactly when the
 * other panels do: the editor's "game window changed" prompt. Nothing polls
 * the game window. Before edit mode has ever recorded a frame, the game
 * window is read when the grid is needed, until it is found; without one
 * the grid is not drawn.
 */

import {
  currentLayoutFrame,
  storedLayoutFrame,
} from "$lib/hud-layout/local-frame";
import type { LayoutRect } from "$lib/hud-layout/transform";

/** The game window found while no frame is stored. */
let fallback = $state.raw<LayoutRect | null>(null);
let loading = false;

/** The game window the grid is drawn against; `null` when unknown. */
export function teamPanelGame(): LayoutRect | null {
  return storedLayoutFrame()?.game ?? fallback;
}

/**
 * Reads the game window while no frame is stored and none was found yet.
 * Called when the grid is needed (a team, or edit mode), so a game started
 * after the HUD is still found.
 */
export async function loadTeamPanelGame(): Promise<void> {
  if (storedLayoutFrame() || fallback || loading) return;
  loading = true;
  try {
    fallback = (await currentLayoutFrame())?.game ?? null;
  } finally {
    loading = false;
  }
}
