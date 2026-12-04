/**
 * @file Whether the game window moved or was resized since the layout was
 * last lined up with it, so edit mode can offer to move (and scale) every
 * panel after it, and which window the layout is lined up with after an
 * edit. The reference is this machine's layout frame
 * (`$lib/hud-layout/local-frame`), which only a game window that was
 * actually found becomes: editing with the game closed changes nothing about
 * it, so the next edit with the game open does not ask to follow.
 */
import {
  framesMatch,
  type FramePanel,
  type StoredLayoutFrame,
} from "$lib/hud-layout/transform";

export type FrameChange = { from: StoredLayoutFrame; to: StoredLayoutFrame };

/**
 * The change from `stored` to `current`, or null when there is nothing to
 * follow: no reference yet, no game window on this monitor now, another
 * monitor, or (within rounding) the same frame.
 */
export function frameChange(
  stored: StoredLayoutFrame | null,
  current: StoredLayoutFrame | null,
): FrameChange | null {
  if (!stored || !current || stored.monitorKey !== current.monitorKey) {
    return null;
  }
  return framesMatch(stored, current) ? null : { from: stored, to: current };
}

/**
 * The frame to record when an edit ends or a game window prompt is answered;
 * `null`: record nothing. `current` is the game window found now (with the
 * shown panels' boxes); `takeWindow`, whether it may replace the reference
 * (false while a prompt is unanswered, so it is asked again). Without a
 * window now, the reference keeps its window and only takes the panels'
 * boxes; without either, there is nothing to line up with yet.
 */
export function nextLayoutFrame(
  stored: StoredLayoutFrame | null,
  current: StoredLayoutFrame | null,
  panels: readonly FramePanel[],
  takeWindow: boolean,
): StoredLayoutFrame | null {
  if (current && (takeWindow || !stored)) return current;
  return stored ? { ...stored, panels } : null;
}
