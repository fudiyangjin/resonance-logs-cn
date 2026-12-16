/**
 * @file Moving a HUD layout from one screen to another.
 *
 * A layout frame is what a layout is lined up with: the HUD's monitor and
 * the game window on it, in canvas coordinates (CSS px from the monitor's
 * top-left). The game anchors its own UI (skill bar, team panel,
 * boss bar) to its window's edges and centre and scales it by
 * `gameUiScale`, so panels do the same: each keeps its distance from the
 * nearest of those anchors times the ratio of the two UI scales, and its
 * size scales by that ratio.
 *
 * A frame exists only while the game window is known: a layout edited with
 * the game closed is lined up with no window, and guessing one (say, the
 * whole monitor) would rescale every panel the first time the real window
 * shows up.
 *
 * Panels are packed tightly by letting their boxes touch or overlap, so the
 * frame also records the shown panels' boxes: panels close together move as
 * one group and keep their shape. What of a group showed on the screen stays
 * on it, so a group hanging off the screen's edge on purpose keeps hanging
 * off. Pure functions only.
 */

export type LayoutPoint = { x: number; y: number };

export type LayoutRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

/** A shown panel when the frame was taken. */
export type FramePanel = {
  /** Its stored position: the point the layout walkers hand to `point`. */
  at: LayoutPoint;
  /** Its box as edit mode measured it. */
  box: LayoutRect;
};

export type LayoutFrame = {
  /** The HUD's monitor, CSS px. */
  width: number;
  height: number;
  /** The game's client area on it, as it was found. */
  game: LayoutRect;
  /** The shown panels when the frame was taken; none for a frame read
   * outside edit mode. */
  panels?: readonly FramePanel[];
};

/** This machine's frame, with the monitor it was taken on (`x,y` of the
 * monitor), which only edit mode compares; shares carry the frame alone. */
export type StoredLayoutFrame = LayoutFrame & {
  monitorKey: string;
  /** "page": measured over the page's pixel ratio. Frames recorded before
   * have none: their monitor and game window were measured over Tauri's
   * `scaleFactor`, which leaves out Windows' text size. */
  unit?: "page";
};

/** How every stored HUD position and size changes together. */
export type LayoutTransform = {
  /** False when sizes stay as they are (a plain move). */
  readonly resizes: boolean;
  point(point: LayoutPoint): LayoutPoint;
  /** A panel's scale factor. */
  scale(value: number): number;
  /** An icon size in px. */
  icon(value: number): number;
};

export const SCALE_MIN = 0.5;
export const SCALE_MAX = 2.5;
export const ICON_SIZE_MIN = 24;
export const ICON_SIZE_MAX = 120;
/** Size of an icon that never stored one. */
export const DEFAULT_ICON_SIZE = 44;

/** Smaller differences are rounding noise, not a different frame. */
const MATCH_TOLERANCE = 2;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Scale values keep two decimals, pixel sizes are whole. */
export function roundScale(value: number): number {
  return Math.round(value * 100) / 100;
}

export function offsetTransform(offset: LayoutPoint): LayoutTransform {
  return {
    resizes: false,
    point: (point) => ({ x: point.x + offset.x, y: point.y + offset.y }),
    scale: (value) => value,
    icon: (value) => value,
  };
}

/** The game's design resolution: its UI is laid out for this size. */
export const GAME_UI_WIDTH = 1920;
export const GAME_UI_HEIGHT = 1080;

/**
 * How much the game scales its UI in a window of this size (the client
 * area): its canvas matches width or height, whichever keeps the whole
 * 1920×1080 design on screen. Any unit works, the result is a ratio.
 */
export function gameUiScale(game: { width: number; height: number }): number {
  return Math.min(game.width / GAME_UI_WIDTH, game.height / GAME_UI_HEIGHT);
}

function near(a: number, b: number): boolean {
  return Math.abs(a - b) <= MATCH_TOLERANCE;
}

export function framesMatch(a: LayoutFrame, b: LayoutFrame): boolean {
  const ga = a.game;
  const gb = b.game;
  return (
    near(a.width, b.width) &&
    near(a.height, b.height) &&
    near(ga.left, gb.left) &&
    near(ga.top, gb.top) &&
    near(ga.width, gb.width) &&
    near(ga.height, gb.height)
  );
}

/**
 * Boxes at most this far apart move as one group: each panel's edit frame
 * reaches 10 px past its box, so this is where two frames touch.
 */
export const PANEL_GROUP_GAP = 20;
// A fractional screen origin and CSS scaling can round the two edges
// independently, even after a measured box is mapped back to its anchor.
const GROUP_GAP_TOLERANCE = 0.05;

function gapBetween(a: LayoutRect, b: LayoutRect): number {
  const x = Math.max(a.left - (b.left + b.width), b.left - (a.left + a.width));
  const y = Math.max(a.top - (b.top + b.height), b.top - (a.top + a.height));
  return Math.max(x, y, 0);
}

function boundingBox(rects: readonly LayoutRect[]): LayoutRect {
  const left = Math.min(...rects.map((rect) => rect.left));
  const top = Math.min(...rects.map((rect) => rect.top));
  const right = Math.max(...rects.map((rect) => rect.left + rect.width));
  const bottom = Math.max(...rects.map((rect) => rect.top + rect.height));
  return { left, top, width: right - left, height: bottom - top };
}

type PanelGroup = { box: LayoutRect; members: LayoutPoint[] };

/** Panels whose boxes touch, overlap or nearly do, transitively. */
export function groupPanels(panels: readonly FramePanel[]): PanelGroup[] {
  const parent = panels.map((_, index) => index);
  const root = (index: number): number => {
    let current = index;
    while (parent[current] !== current) current = parent[current]!;
    return current;
  };
  for (let a = 0; a < panels.length; a++) {
    for (let b = a + 1; b < panels.length; b++) {
      const gap = gapBetween(panels[a]!.box, panels[b]!.box);
      if (gap <= PANEL_GROUP_GAP + GROUP_GAP_TOLERANCE) {
        parent[root(b)] = root(a);
      }
    }
  }
  const groups = new Map<number, FramePanel[]>();
  panels.forEach((panel, index) => {
    const members = groups.get(root(index));
    if (members) members.push(panel);
    else groups.set(root(index), [panel]);
  });
  return [...groups.values()].map((members) => ({
    box: boundingBox(members.map((panel) => panel.box)),
    members: members.map((panel) => panel.at),
  }));
}

type Axis = {
  /** Screen size along the axis (the screen starts at 0). */
  screen: number;
  start: number;
  size: number;
};

/**
 * Where a box of `size` starting at `start` goes along one axis. The third
 * of the game window its centre is in picks the anchor it keeps its distance
 * from (start edge, centre or end edge); beyond the window it keeps its
 * distance from the nearer edge. Its start then stays on the screen, and so
 * does as much of it as showed before.
 */
function placeAxis(
  start: number,
  size: number,
  from: Axis,
  to: Axis,
  k: number,
): number {
  const centre = start + size / 2;
  const fromEnd = from.start + from.size;
  let next: number;
  if (centre < from.start + from.size / 3) {
    next = to.start + k * (start - from.start);
  } else if (centre > fromEnd - from.size / 3) {
    next = to.start + to.size - k * (fromEnd - start);
  } else {
    next = to.start + to.size / 2 + k * (start - (from.start + from.size / 2));
  }
  const shown = Math.min(size, Math.max(0, from.screen - start));
  return clamp(next, 0, Math.max(0, to.screen - k * shown));
}

const pointKey = (point: LayoutPoint): string =>
  `${Math.round(point.x)},${Math.round(point.y)}`;

/** Maps a layout lined up with `from` onto `to`; `null` when they match. */
export function frameTransform(
  from: LayoutFrame,
  to: LayoutFrame,
): LayoutTransform | null {
  if (framesMatch(from, to)) return null;
  const a = from.game;
  const b = to.game;
  const k = gameUiScale(b) / gameUiScale(a);
  const fromX: Axis = { screen: from.width, start: a.left, size: a.width };
  const toX: Axis = { screen: to.width, start: b.left, size: b.width };
  const fromY: Axis = { screen: from.height, start: a.top, size: a.height };
  const toY: Axis = { screen: to.height, start: b.top, size: b.height };

  /** A box's new top-left; members keep their offset from it, scaled. */
  type Placement = { from: LayoutPoint; to: LayoutPoint };
  const place = (box: LayoutRect): Placement => ({
    from: { x: box.left, y: box.top },
    to: {
      x: placeAxis(box.left, box.width, fromX, toX, k),
      y: placeAxis(box.top, box.height, fromY, toY, k),
    },
  });
  const placements = new Map<string, Placement>();
  for (const group of groupPanels(from.panels ?? [])) {
    const placement = place(group.box);
    for (const at of group.members) placements.set(pointKey(at), placement);
  }

  return {
    resizes: k !== 1,
    // A point no measured panel stands on is a box of its own, of no size.
    point: (point) => {
      const placement =
        placements.get(pointKey(point)) ??
        place({ left: point.x, top: point.y, width: 0, height: 0 });
      return {
        x: Math.round(placement.to.x + k * (point.x - placement.from.x)),
        y: Math.round(placement.to.y + k * (point.y - placement.from.y)),
      };
    },
    scale: (value) => clamp(roundScale(value * k), SCALE_MIN, SCALE_MAX),
    icon: (value) => clamp(Math.round(value * k), ICON_SIZE_MIN, ICON_SIZE_MAX),
  };
}

/** A game window's client rect (physical px) on a monitor, in its canvas. */
export function gameRectOnMonitor(
  rect: { x: number; y: number; width: number; height: number },
  monitor: { x: number; y: number; scale: number },
): LayoutRect {
  return {
    left: (rect.x - monitor.x) / monitor.scale,
    top: (rect.y - monitor.y) / monitor.scale,
    width: rect.width / monitor.scale,
    height: rect.height / monitor.scale,
  };
}

/**
 * `frame` with its monitor and game window scaled by `factor`; the panels'
 * boxes, measured in the page, stay as they are.
 */
export function scaleFrame<F extends LayoutFrame>(frame: F, factor: number): F {
  const { game } = frame;
  return {
    ...frame,
    width: frame.width * factor,
    height: frame.height * factor,
    game: {
      left: game.left * factor,
      top: game.top * factor,
      width: game.width * factor,
      height: game.height * factor,
    },
  };
}

/** Whether a rect's centre lies on a canvas of this size. */
export function centreOnCanvas(
  rect: LayoutRect,
  width: number,
  height: number,
): boolean {
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  return x >= 0 && x <= width && y >= 0 && y <= height;
}
