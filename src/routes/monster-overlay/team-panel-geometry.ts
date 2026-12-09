/**
 * @file Where the game draws its team panel, from the game window alone.
 *
 * The PC team panel hangs off the top-right corner of the game's UI canvas
 * (prefabs `main_team_sub_pc`, steady layout derived in
 * StarResonanceTool-main/分析/队伍HUD/2026-11-28). The canvas is the game's
 * client area and scales its 1920×1080 design by `gameUiScale`, so a card's
 * place follows from the client rect: its left edge `fromRight` design units
 * left of the right edge, its top `fromTop` units below the top edge.
 *
 * Positions are canvas px (logical px from the HUD monitor's top-left), the
 * same space as `LayoutRect`. Pure functions only.
 */

import {
  gameUiScale,
  type LayoutPoint,
  type LayoutRect,
} from "$lib/hud-layout/transform";
import type {
  TeammateCdSlotKind,
  TeammateCdSlotSide,
} from "$lib/settings-store";

/** A member card, game design units. */
export const TEAM_CARD_WIDTH = 195;
export const TEAM_CARD_HEIGHT = 32;

/** Centre of the level number below the card's class icon, card units. */
const LEVEL_CENTRE = { x: 16, y: 31 };
/** Font size of the spec label drawn over the level number, design units. */
export const SPEC_LABEL_FONT = 11;

type CardAnchor = { fromRight: number; fromTop: number };

const column = (fromRight: number, tops: readonly number[]): CardAnchor[] =>
  tops.map((fromTop) => ({ fromRight, fromTop }));

/** Five-member panel: one column, rows 1–5. */
const FIVE_CARDS = column(228, [262, 306, 350, 394, 438]);

/** Twenty-member panel by group: 1/3 left column, 2/4 right, 3/4 lower. */
const TWENTY_CARDS: readonly CardAnchor[][] = [
  column(432.03, [267, 309, 351, 393, 435]),
  column(226.96, [267, 309, 351, 393, 435]),
  column(432.07, [486, 528, 570, 612, 654]),
  [...column(227, [486, 528, 570, 612]), { fromRight: 226.96, fromTop: 654.3 }],
];

function cardAnchor(
  kind: TeammateCdSlotKind,
  group: number,
  row: number,
): CardAnchor | undefined {
  const cards = kind === "five" ? FIVE_CARDS : TWENTY_CARDS[group - 1];
  return cards?.[row - 1];
}

/** A card of the game's team panel; `null` for a slot it has no card for. */
export function teamCardRect(
  game: LayoutRect,
  kind: TeammateCdSlotKind,
  group: number,
  row: number,
): LayoutRect | null {
  const anchor = cardAnchor(kind, group, row);
  if (!anchor) return null;
  const s = gameUiScale(game);
  return {
    left: game.left + game.width - anchor.fromRight * s,
    top: game.top + anchor.fromTop * s,
    width: TEAM_CARD_WIDTH * s,
    height: TEAM_CARD_HEIGHT * s,
  };
}

/** The grid's anchor: its first card's top-left, moved by the fine-tune
 * offset (game UI units). */
export function teamPanelAnchor(
  game: LayoutRect,
  kind: TeammateCdSlotKind,
  nudge: LayoutPoint,
): LayoutPoint {
  const first = teamCardRect(game, kind, 1, 1)!;
  const s = gameUiScale(game);
  return { x: first.left + nudge.x * s, y: first.top + nudge.y * s };
}

/**
 * The fine-tune offset (game UI units) that puts the anchor at `point`. The
 * editor places panels on whole pixels while the card's corner rarely is
 * one, so less than half a pixel off the card is the card itself: no offset.
 */
export function teamPanelNudge(
  game: LayoutRect,
  kind: TeammateCdSlotKind,
  point: LayoutPoint,
): LayoutPoint {
  const first = teamCardRect(game, kind, 1, 1)!;
  const s = gameUiScale(game);
  const axis = (delta: number) => (Math.abs(delta) < 0.5 ? 0 : delta / s);
  return { x: axis(point.x - first.left), y: axis(point.y - first.top) };
}

/** A card relative to the grid's anchor (the first card's top-left). */
export function relativeCardRect(
  game: LayoutRect,
  kind: TeammateCdSlotKind,
  group: number,
  row: number,
): LayoutRect | null {
  const card = teamCardRect(game, kind, group, row);
  const first = teamCardRect(game, kind, 1, 1)!;
  if (!card) return null;
  return { ...card, left: card.left - first.left, top: card.top - first.top };
}

/** Which way a card's icons extend: the twenty-member panel's right column
 * (groups 2/4) has its own setting. */
export function slotSide(
  kind: TeammateCdSlotKind,
  group: number,
  sides: {
    five: TeammateCdSlotSide;
    left: TeammateCdSlotSide;
    right: TeammateCdSlotSide;
  },
): TeammateCdSlotSide {
  if (kind === "five") return sides.five;
  return group % 2 === 0 ? sides.right : sides.left;
}

export type SlotIconRow = {
  /** The row's edge nearest the card: its right edge when it extends left. */
  x: number;
  top: number;
  side: TeammateCdSlotSide;
};

/** Icons of `size` px beside `card`, `gap` px off it, centred on it. */
export function slotIconRow(
  card: LayoutRect,
  side: TeammateCdSlotSide,
  size: number,
  gap: number,
): SlotIconRow {
  return {
    x: side === "left" ? card.left - gap : card.left + card.width + gap,
    top: card.top + (card.height - size) / 2,
    side,
  };
}

/** Centre of the spec label: over the level number below the class icon. */
export function specLabelCentre(card: LayoutRect, scale: number): LayoutPoint {
  return {
    x: card.left + LEVEL_CENTRE.x * scale,
    y: card.top + LEVEL_CENTRE.y * scale,
  };
}
