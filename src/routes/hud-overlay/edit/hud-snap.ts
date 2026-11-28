/**
 * @file Alignment snapping for a panel being dragged in the HUD editor.
 *
 * A snap line is a position on one axis that the moving panel's start,
 * centre or end edge can lock onto, plus the span it covers on the other axis
 * so its guide can be drawn where the aligned things actually are.
 */
import { rectBottom, rectRight, type Rect } from "../hud-geometry";

export type SnapAxis = "x" | "y";

export type SnapLine = {
  axis: SnapAxis;
  at: number;
  from: number;
  to: number;
};

/** A guide drawn while the panel sits on a snap line. */
export type SnapGuide = SnapLine;

export type SnapResult = { dx: number; dy: number; guides: SnapGuide[] };

export const SNAP_THRESHOLD = 6;

/** Start, centre and end edges of `rect` on both axes. */
export function rectSnapLines(rect: Rect): SnapLine[] {
  const right = rectRight(rect);
  const bottom = rectBottom(rect);
  const span = (axis: SnapAxis, at: number): SnapLine =>
    axis === "x"
      ? { axis, at, from: rect.top, to: bottom }
      : { axis, at, from: rect.left, to: right };
  return [
    span("x", rect.left),
    span("x", rect.left + rect.width / 2),
    span("x", right),
    span("y", rect.top),
    span("y", rect.top + rect.height / 2),
    span("y", bottom),
  ];
}

/** The two centre lines of the canvas, spanning all of it. */
export function centreSnapLines(area: Rect): SnapLine[] {
  return [
    {
      axis: "x",
      at: area.left + area.width / 2,
      from: area.top,
      to: rectBottom(area),
    },
    {
      axis: "y",
      at: area.top + area.height / 2,
      from: area.left,
      to: rectRight(area),
    },
  ];
}

function edges(rect: Rect, axis: SnapAxis): number[] {
  return axis === "x"
    ? [rect.left, rect.left + rect.width / 2, rectRight(rect)]
    : [rect.top, rect.top + rect.height / 2, rectBottom(rect)];
}

function closestShift(
  rect: Rect,
  lines: readonly SnapLine[],
  axis: SnapAxis,
  threshold: number,
): number | null {
  let best: number | null = null;
  for (const line of lines) {
    if (line.axis !== axis) continue;
    for (const edge of edges(rect, axis)) {
      const shift = line.at - edge;
      if (Math.abs(shift) > threshold) continue;
      if (best === null || Math.abs(shift) < Math.abs(best)) best = shift;
    }
  }
  return best;
}

/** Guides for every line one of `rect`'s edges sits on, stretched to cover the rect too. */
export function guidesFor(
  rect: Rect,
  lines: readonly SnapLine[],
  axes: { x: boolean; y: boolean },
): SnapGuide[] {
  const guides: SnapGuide[] = [];
  for (const line of lines) {
    if (!axes[line.axis]) continue;
    if (
      !edges(rect, line.axis).some((edge) => Math.abs(edge - line.at) < 0.5)
    ) {
      continue;
    }
    const [from, to] =
      line.axis === "x"
        ? [rect.top, rectBottom(rect)]
        : [rect.left, rectRight(rect)];
    guides.push({
      axis: line.axis,
      at: line.at,
      from: Math.min(line.from, from),
      to: Math.max(line.to, to),
    });
  }
  return guides;
}

/**
 * The shift that puts the nearest edge of `rect` on a snap line within
 * `threshold`, per axis. `axes` turns an axis off (e.g. when Shift locks the
 * drag to the other one).
 */
export function snapMove(
  rect: Rect,
  lines: readonly SnapLine[],
  options: { threshold?: number; axes?: { x: boolean; y: boolean } } = {},
): SnapResult {
  const threshold = options.threshold ?? SNAP_THRESHOLD;
  const axes = options.axes ?? { x: true, y: true };
  const dx = axes.x ? (closestShift(rect, lines, "x", threshold) ?? 0) : 0;
  const dy = axes.y ? (closestShift(rect, lines, "y", threshold) ?? 0) : 0;
  const snapped: Rect = { ...rect, left: rect.left + dx, top: rect.top + dy };
  return { dx, dy, guides: guidesFor(snapped, lines, axes) };
}
