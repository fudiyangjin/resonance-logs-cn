/**
 * @file Whether the game window moved since the layout was last lined up
 * with it, so edit mode can offer to move every panel after it.
 *
 * The reference is the game window's top-left corner, in canvas coordinates
 * of the monitor the HUD was on. It is machine state, kept in localStorage,
 * never in a profile or an export.
 */
import { rectBottom, rectRight, type Point, type Rect } from "../hud-geometry";

export type GameWindowReference = {
  monitorKey: string;
  left: number;
  top: number;
};

/** Smaller moves are rounding noise, not the game window being moved. */
export const GAME_MOVE_MIN = 2;

const STORAGE_KEY = "hud-game-window-reference";

function centreInside(rect: Rect, area: Rect): boolean {
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  return (
    x >= area.left &&
    x <= rectRight(area) &&
    y >= area.top &&
    y <= rectBottom(area)
  );
}

/** The reference to keep for a game window, or null when it is not on this monitor. */
export function gameWindowReference(
  monitorKey: string,
  game: Rect,
  canvas: Rect,
): GameWindowReference | null {
  if (!centreInside(game, canvas)) return null;
  return { monitorKey, left: game.left, top: game.top };
}

/**
 * How far the game window's top-left corner moved since `reference`, or null
 * when there is nothing to follow: no reference, another monitor, or a move
 * below `GAME_MOVE_MIN`.
 */
export function gameWindowShift(
  reference: GameWindowReference | null,
  monitorKey: string,
  game: Rect,
  canvas: Rect,
): Point | null {
  if (!reference || reference.monitorKey !== monitorKey) return null;
  if (!centreInside(game, canvas)) return null;
  const x = Math.round(game.left - reference.left);
  const y = Math.round(game.top - reference.top);
  if (Math.abs(x) < GAME_MOVE_MIN && Math.abs(y) < GAME_MOVE_MIN) return null;
  return { x, y };
}

export function readGameWindowReference(): GameWindowReference | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (
      typeof value === "object" &&
      value !== null &&
      "monitorKey" in value &&
      "left" in value &&
      "top" in value &&
      typeof value.monitorKey === "string" &&
      Number.isFinite(value.left) &&
      Number.isFinite(value.top)
    ) {
      return {
        monitorKey: value.monitorKey,
        left: value.left as number,
        top: value.top as number,
      };
    }
  } catch {
    // Unreadable storage means no reference yet.
  }
  return null;
}

export function writeGameWindowReference(reference: GameWindowReference): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(reference));
  } catch {
    // Without storage the next session simply has no reference.
  }
}
