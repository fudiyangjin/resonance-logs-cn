/**
 * @file Whether the game window moved or was resized since the layout was
 * last lined up with it, so edit mode can offer to move (and scale) every
 * panel after it. The reference is this machine's layout frame
 * (`$lib/hud-layout/local-frame`).
 */
import { framesMatch, type StoredLayoutFrame } from "$lib/hud-layout/transform";

export type FrameChange = { from: StoredLayoutFrame; to: StoredLayoutFrame };

/**
 * The change from `stored` to `current`, or null when there is nothing to
 * follow: no reference yet, another monitor, no game window on this monitor
 * now, or (within rounding) the same frame.
 */
export function frameChange(
  stored: StoredLayoutFrame | null,
  current: StoredLayoutFrame,
): FrameChange | null {
  if (!stored || stored.monitorKey !== current.monitorKey) return null;
  if (!current.game || framesMatch(stored, current)) return null;
  return { from: stored, to: current };
}
