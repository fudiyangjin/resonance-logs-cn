/**
 * @file The game window the teammate CD grid lines up with.
 *
 * It is the one the HUD layout is lined up with (`hudLayoutFrame`, recorded
 * by edit mode), so the grid follows a resized game window exactly when the
 * other panels do: the editor's "game window changed" prompt. Nothing polls
 * the game window. Before edit mode has ever recorded a frame, the game
 * window is read once, when the grid is first needed.
 */

import {
  currentLayoutFrame,
  storedLayoutFrame,
} from "$lib/hud-layout/local-frame";
import {
  gameOf,
  type LayoutFrame,
  type LayoutRect,
} from "$lib/hud-layout/transform";

/** The frame read while none is stored; the whole monitor stands in for a
 * game window that was not found. */
let fallback = $state.raw<LayoutFrame | null>(null);
let loading = false;

/** The game window the grid is drawn against; `null` when unknown. */
export function teamPanelGame(): LayoutRect | null {
  const frame = storedLayoutFrame() ?? fallback;
  return frame ? gameOf(frame) : null;
}

/**
 * Reads the game window while no frame is stored and no game window was
 * found yet. Called when the grid is needed (a team, or edit mode), so a
 * game started after the HUD is still found.
 */
export async function loadTeamPanelGame(): Promise<void> {
  if (storedLayoutFrame() || fallback?.game || loading) return;
  loading = true;
  try {
    const frame = await currentLayoutFrame();
    if (frame) fallback = frame;
  } finally {
    loading = false;
  }
}
