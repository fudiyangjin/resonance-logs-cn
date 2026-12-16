/**
 * @file HUD layout editor: selection, drag, resize, snapping, keyboard nudges,
 * moving the whole layout and following the game window.
 *
 * Gestures only move a preview (`previewFor`, `groupOffset`); the settings are
 * written once when a gesture ends, and only when the rounded value actually
 * changed. Panels snap and are picked by what they draw (their ink) and stay
 * on the monitor by their box, since tightly packed boxes overlap.
 * Moving the whole layout offsets every profile of every layer.
 * Following the game window moves and scales
 * it with the same transform an imported share's layout goes through.
 * Keyboard nudges are merged and written after a short pause. The geometry and
 * snapping rules are pure functions (`hud-geometry`, `hud-snap`) so they are
 * unit tested; this class only holds the state between pointer events.
 */
import { tick } from "svelte";
import { commands } from "$lib/bindings";
import { HUD_DOMAINS, type HudDomain } from "$lib/hud-domain";
import { isHudDomainEnabled } from "$lib/hud-domain-rules.svelte";
import {
  frameOn,
  rememberLayoutFrame,
  storedLayoutFrame,
} from "$lib/hud-layout/local-frame";
import {
  frameTransform,
  gameRectOnMonitor,
  offsetTransform,
  type FramePanel,
  type LayoutTransform,
} from "$lib/hud-layout/transform";
import { applyHudLayoutTransform } from "$lib/hud-layout/walk";
import {
  clampValue,
  intersectRects,
  isMostlyOutside,
  panelGrip,
  resizeRatio,
  roundPoint,
  samePoint,
  shiftIntoArea,
  translateRect,
  unionRects,
  type Point,
  type Rect,
} from "../hud-geometry";
import { pinUnplacedIcons } from "../../game-overlay/game-layout-targets";
import {
  hudPanelUnder,
  hudPanels,
  measureHudInk,
  measureHudPanel,
  observeHudPanels,
  type HudPanelEntry,
} from "../hud-panels";
import { hudRuntime, setHudEditLayer } from "../hud-runtime.svelte";
import { hudViewport } from "../hud-viewport.svelte";
import {
  isDetached,
  roundLayoutSize,
  type HudLayoutTarget,
} from "../layout-target";
import { arrangeInRows } from "./hud-arrange";
import {
  frameChange,
  nextLayoutFrame,
  type FrameChange,
} from "./hud-game-follow";
import {
  centreSnapLines,
  guidesFor,
  rectSnapLines,
  snapMove,
  type SnapGuide,
  type SnapLine,
} from "./hud-snap";

const DRAG_THRESHOLD = 3;
const NUDGE_COMMIT_MS = 400;
/** Layer order for "reset positions", matching the drawing order. */
const LAYER_ORDER: readonly HudDomain[] = [
  "game",
  "monster",
  "damage",
  "minimap",
];

/**
 * A gesture's uncommitted result. `ratio` scales the panel as a whole;
 * `size` is the layout size a resize would commit (null when not resizing),
 * which panels sized in pixels draw with instead of scaling.
 */
export type HudPanelPreview = {
  dx: number;
  dy: number;
  ratio: number;
  size: number | null;
};

export type HudResizeReadout = { text: string; x: number; y: number };

type Gesture = {
  kind: "move" | "resize";
  target: HudLayoutTarget;
  element: HTMLElement;
  pointerId: number;
  startX: number;
  startY: number;
  startRect: Rect;
  startInk: Rect;
  startPosition: Point;
  startSize: number;
  lines: SnapLine[];
  started: boolean;
};

/** Where a dragged panel (or the whole layout) started; `keep` is the part
 * that stays on the monitor. */
type DragStart = { keep: Rect; ink: Rect };

/** Dragging empty canvas: every panel moves together. */
type MoveAllGesture = {
  element: HTMLElement;
  pointerId: number;
  startX: number;
  startY: number;
  /** The shown panels together, but for those on the game's UI; what of
   * them showed stays on the monitor. */
  start: DragStart;
  lines: SnapLine[];
  started: boolean;
};

class HudEditor {
  selectedId = $state<string | null>(null);
  snap = $state(true);
  dock = $state<"top" | "bottom">("top");
  /** Game window client area in canvas coordinates, when it was found. */
  gameRect = $state.raw<Rect | null>(null);
  /** Last measured box of each mounted panel, in canvas coordinates. */
  rects = $state.raw<Record<string, Rect>>({});
  /** Where each detached panel's box goes back to on the game's UI, from
   * the same measurement as `rects`. */
  attachedHomes = $state.raw<Record<string, Rect>>({});
  guides = $state.raw<SnapGuide[]>([]);
  readout = $state.raw<HudResizeReadout | null>(null);
  /** True while a drag or resize is past its threshold. */
  dragging = $state(false);
  /** Preview offset of every layer while the whole layout is dragged. */
  groupOffset = $state.raw<Point | null>(null);
  /** The game window moved or was resized since the layout was lined up
   * with it. */
  gameChanged = $state.raw<FrameChange | null>(null);

  #preview = $state.raw<{ id: string } & HudPanelPreview>({
    id: "",
    dx: 0,
    dy: 0,
    ratio: 1,
    size: null,
  });
  #gesture: Gesture | null = null;
  #moveAll: MoveAllGesture | null = null;
  #nudgeTimer: ReturnType<typeof setTimeout> | null = null;
  #gameRequest = 0;
  #measureFrame: number | null = null;
  #onFinish: (() => void) | null = null;
  #stopPanelWatch: (() => void) | null = null;

  get active(): boolean {
    return hudRuntime.editing;
  }

  previewFor(id: string): HudPanelPreview | null {
    const preview = this.#preview;
    return preview.id === id ? preview : null;
  }

  /** Panels whose box is (almost) entirely off the monitor. Panels on the
   * game's own UI go where the game window puts them. */
  get offscreenIds(): string[] {
    const area = hudViewport.canvas;
    const panels = hudPanels();
    return Object.entries(this.rects)
      .filter(
        ([id, rect]) =>
          !panels.get(id)?.target.attached && isMostlyOutside(rect, area),
      )
      .map(([id]) => id);
  }

  /** Panels moved off their place on the game's UI (`isDetached`). */
  get detachedIds(): string[] {
    const panels = hudPanels();
    return Object.keys(this.rects).filter((id) => {
      const target = panels.get(id)?.target;
      return !!target && isDetached(target);
    });
  }

  begin(onFinish: () => void): void {
    this.#onFinish = onFinish;
    for (const domain of HUD_DOMAINS) {
      setHudEditLayer(domain, isHudDomainEnabled(domain));
    }
    window.addEventListener("keydown", this.#onKeyDown);
    this.#stopPanelWatch = observeHudPanels(() => this.scheduleMeasure());
    this.scheduleMeasure();
  }

  end(): void {
    this.#gameRequest++;
    try {
      this.#cancelGesture();
      this.flushNudge();
      // An unanswered game window prompt keeps the old reference, so it is
      // asked again (and an undone follow stays undone).
      if (this.active) this.#rememberLayout(!this.gameChanged);
    } finally {
      this.#releaseSession();
    }
  }

  #releaseSession(): void {
    window.removeEventListener("keydown", this.#onKeyDown);
    this.#stopPanelWatch?.();
    this.#stopPanelWatch = null;
    if (this.#measureFrame !== null) cancelAnimationFrame(this.#measureFrame);
    this.#measureFrame = null;
    this.#onFinish = null;
    this.selectedId = null;
    this.rects = {};
    this.attachedHomes = {};
    this.gameRect = null;
    this.gameChanged = null;
  }

  select(id: string | null): void {
    if (id !== this.selectedId) this.flushNudge();
    this.selectedId = id;
  }

  /** Brings a panel to the front and gives it keyboard focus. */
  focusPanel(id: string): void {
    this.select(id);
    hudPanels().get(id)?.element.focus({ preventScroll: true });
  }

  setLayerShown(domain: HudDomain, shown: boolean): void {
    const selected = this.selectedId
      ? hudPanels().get(this.selectedId)
      : undefined;
    if (!shown && selected?.target.layer === domain) this.select(null);
    setHudEditLayer(domain, shown);
    this.scheduleMeasure();
  }

  /**
   * Pointer down on empty canvas clears the selection; dragging from there
   * moves the whole layout.
   */
  canvasPointerDown(event: PointerEvent): void {
    if (!this.active || event.button !== 0 || this.#gesture || this.#moveAll) {
      return;
    }
    const target = event.target as Element | null;
    if (target?.closest(".overlay-group,.hud-edit-toolbar")) return;
    this.select(null);
    (document.activeElement as HTMLElement | null)?.blur?.();

    const entries = this.#movablePanels();
    const box = unionRects(
      entries.map((entry) => measureHudPanel(entry.element)),
    );
    const ink = unionRects(
      entries.map((entry) => measureHudInk(entry.element)),
    );
    if (!box || !ink) return;
    event.preventDefault();
    const element = document.documentElement;
    element.setPointerCapture(event.pointerId);
    element.addEventListener("pointermove", this.#onMoveAllMove);
    element.addEventListener("pointerup", this.#onMoveAllUp);
    element.addEventListener("pointercancel", this.#onMoveAllCancel);
    // Every panel moves, so only the screen and the game window are lines.
    const lines = [...centreSnapLines(hudViewport.canvas)];
    if (this.gameRect) lines.push(...rectSnapLines(this.gameRect));
    this.#moveAll = {
      element,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      start: {
        keep: intersectRects(box, hudViewport.canvas) ?? panelGrip(box),
        ink,
      },
      lines,
      started: false,
    };
  }

  /**
   * Moves (and after a resize, scales) every panel after the game window,
   * then takes it as the new reference. Panels packed together move as one
   * and stay on the monitor (`frameTransform`).
   */
  async followGameWindow(): Promise<void> {
    const change = this.gameChanged;
    if (!change) return;
    this.gameChanged = null;
    const transform = frameTransform(change.from, change.to);
    if (transform) {
      this.#transformEverything(transform);
      // The reference keeps the panels' boxes as they are now drawn.
      await tick();
    }
    this.#rememberLayout(true);
  }

  /** Puts a detached panel back on its place on the game's UI. */
  reattach(id: string): void {
    const target = hudPanels().get(id)?.target;
    if (!target) return;
    this.flushNudge();
    target.reset();
    this.scheduleMeasure();
  }

  /** Keeps the layout as it is and takes the game window as it is now. */
  dismissGameChanged(): void {
    this.#rememberLayout(true);
    this.gameChanged = null;
  }

  pointerDown(pressed: HudLayoutTarget, event: PointerEvent): void {
    if (!this.active || event.button !== 0) return;
    const onHandle = (event.target as Element | null)?.closest(
      "[data-hud-resize]",
    );
    // Over another panel's empty box, the panel drawn under the pointer is
    // the one meant.
    const picked: HudPanelEntry | null = onHandle
      ? null
      : hudPanelUnder(event.clientX, event.clientY);
    const target = picked?.target ?? pressed;
    const element = picked?.element ?? (event.currentTarget as HTMLElement);
    event.preventDefault();
    event.stopPropagation();
    // A pending keyboard nudge is written first so the gesture starts from it.
    this.flushNudge();
    this.focusPanel(target.id);
    element.setPointerCapture(event.pointerId);

    const startRect = measureHudPanel(element);
    const startInk = measureHudInk(element);
    const lines: SnapLine[] = [...centreSnapLines(hudViewport.canvas)];
    for (const entry of hudPanels().values()) {
      if (entry.target.id === target.id) continue;
      lines.push(...rectSnapLines(measureHudInk(entry.element)));
    }
    if (this.gameRect) lines.push(...rectSnapLines(this.gameRect));
    // An attached panel snaps back onto its place on the game's UI.
    if (target.attached && target.offset) {
      const { x, y } = target.offset;
      lines.push(...rectSnapLines(translateRect(startInk, -x, -y)));
    }

    this.#gesture = {
      kind: onHandle && target.size ? "resize" : "move",
      target,
      element,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startRect,
      startInk,
      startPosition: { ...target.position },
      startSize: target.size?.value ?? 1,
      lines,
      started: false,
    };
  }

  pointerMove(event: PointerEvent): void {
    const gesture = this.#gesture;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    if (!gesture.started) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      gesture.started = true;
      this.dragging = true;
    }
    if (gesture.kind === "resize") {
      this.#previewResize(gesture, dx, dy, event);
      return;
    }

    const moved = this.#dragDelta(
      { keep: panelGrip(gesture.startRect), ink: gesture.startInk },
      gesture.lines,
      dx,
      dy,
      event,
    );
    this.#preview = {
      id: gesture.target.id,
      dx: moved.x,
      dy: moved.y,
      ratio: 1,
      size: null,
    };
  }

  /**
   * Where a panel dragged by (dx, dy) ends up: Shift keeps one axis, snapping
   * (unless Alt is held) locks an edge of its ink onto a line, and
   * `start.keep` stays on the monitor. Also updates the guides.
   */
  #dragDelta(
    start: DragStart,
    lines: readonly SnapLine[],
    dx: number,
    dy: number,
    event: PointerEvent,
  ): Point {
    const axes = { x: true, y: true };
    if (event.shiftKey) {
      if (Math.abs(dx) >= Math.abs(dy)) {
        dy = 0;
        axes.y = false;
      } else {
        dx = 0;
        axes.x = false;
      }
    }
    const snapping = this.snap && !event.altKey;
    if (snapping) {
      const snapped = snapMove(translateRect(start.ink, dx, dy), lines, {
        axes,
      });
      dx += snapped.dx;
      dy += snapped.dy;
    }
    const shift = shiftIntoArea(
      translateRect(start.keep, dx, dy),
      hudViewport.canvas,
    );
    dx += shift.x;
    dy += shift.y;
    this.guides = snapping
      ? guidesFor(translateRect(start.ink, dx, dy), lines, axes)
      : [];
    return { x: dx, y: dy };
  }

  #onMoveAllMove = (event: PointerEvent): void => {
    const gesture = this.#moveAll;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    if (!gesture.started) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      gesture.started = true;
      this.dragging = true;
    }
    this.groupOffset = this.#dragDelta(
      gesture.start,
      gesture.lines,
      dx,
      dy,
      event,
    );
  };

  #onMoveAllUp = (event: PointerEvent): void => {
    const gesture = this.#moveAll;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const offset = this.groupOffset;
    this.#endMoveAll();
    if (gesture.started && offset) this.#moveEverything(offset);
  };

  #onMoveAllCancel = (event: PointerEvent): void => {
    if (this.#moveAll?.pointerId === event.pointerId) this.#endMoveAll();
  };

  #endMoveAll(): void {
    const gesture = this.#moveAll;
    if (!gesture) return;
    this.#moveAll = null;
    const { element } = gesture;
    element.removeEventListener("pointermove", this.#onMoveAllMove);
    element.removeEventListener("pointerup", this.#onMoveAllUp);
    element.removeEventListener("pointercancel", this.#onMoveAllCancel);
    if (element.hasPointerCapture(gesture.pointerId)) {
      element.releasePointerCapture(gesture.pointerId);
    }
    this.groupOffset = null;
    this.#clearPreview();
  }

  /**
   * Offsets the whole layout: every profile of every layer, shown or not.
   * Icons still on the default grid are pinned first so they come along.
   */
  #moveEverything(offset: Point): void {
    const rounded = roundPoint(offset);
    if (rounded.x === 0 && rounded.y === 0) return;
    this.#transformEverything(offsetTransform(rounded));
  }

  #transformEverything(transform: LayoutTransform): void {
    this.flushNudge();
    pinUnplacedIcons();
    applyHudLayoutTransform(transform);
    this.scheduleMeasure();
  }

  /**
   * Records the layout frame with the shown panels' boxes as they are now
   * (`nextLayoutFrame`); panels on the game's UI follow the game window on
   * their own, so they group no others. `takeWindow`: the game window as it
   * is now becomes the one the layout is lined up with; otherwise, or
   * without one on this monitor, the reference keeps its window. With no
   * game window known at all, nothing is recorded.
   */
  #rememberLayout(takeWindow: boolean): void {
    const monitor = hudViewport.monitor;
    if (!monitor) return;
    this.#measureNow();
    const panels: FramePanel[] = [];
    for (const { target } of this.#movablePanels()) {
      const box = this.rects[target.id];
      if (box) panels.push({ at: { ...target.position }, box });
    }
    const next = nextLayoutFrame(
      storedLayoutFrame(),
      frameOn(monitor, this.gameRect, panels),
      panels,
      takeWindow,
    );
    if (next) rememberLayoutFrame(next);
  }

  /** Panels the layout as a whole moves: not those on the game's UI, which
   * the game window places (`HudLayoutTarget.attached`). */
  #movablePanels(): HudPanelEntry[] {
    return [...hudPanels().values()].filter((entry) => !entry.target.attached);
  }

  pointerUp(event: PointerEvent): void {
    const gesture = this.#gesture;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    this.#gesture = null;
    if (gesture.started) this.#commitGesture(gesture);
    this.#clearPreview();
  }

  pointerCancel(event: PointerEvent): void {
    if (this.#gesture?.pointerId === event.pointerId) this.#cancelGesture();
  }

  nudge(dx: number, dy: number): void {
    const id = this.selectedId;
    const entry = id ? hudPanels().get(id) : undefined;
    if (!id || !entry || this.#gesture || this.#moveAll) return;
    const current = this.#preview.id === id ? this.#preview : null;
    let nextDx = (current?.dx ?? 0) + dx;
    let nextDy = (current?.dy ?? 0) + dy;
    const base = this.rects[id];
    if (base) {
      const shift = shiftIntoArea(
        panelGrip(translateRect(base, nextDx, nextDy)),
        hudViewport.canvas,
      );
      nextDx += shift.x;
      nextDy += shift.y;
    }
    this.#preview = { id, dx: nextDx, dy: nextDy, ratio: 1, size: null };
    if (this.#nudgeTimer !== null) clearTimeout(this.#nudgeTimer);
    this.#nudgeTimer = setTimeout(() => this.flushNudge(), NUDGE_COMMIT_MS);
  }

  /** Writes a pending keyboard nudge now. */
  flushNudge(): void {
    if (this.#nudgeTimer !== null) clearTimeout(this.#nudgeTimer);
    this.#nudgeTimer = null;
    const preview = this.#preview;
    if (!preview.id || this.#gesture) return;
    this.#clearPreview();
    const target = hudPanels().get(preview.id)?.target;
    if (!target) return;
    this.#move(target, {
      x: target.position.x + preview.dx,
      y: target.position.y + preview.dy,
    });
    this.scheduleMeasure();
  }

  resetSelected(): void {
    const target = this.selectedId
      ? hudPanels().get(this.selectedId)?.target
      : undefined;
    if (!target) return;
    this.flushNudge();
    target.reset();
    this.scheduleMeasure();
  }

  /** Moves every panel that is off the monitor back fully onto it. */
  moveOffscreenIntoView(): void {
    this.flushNudge();
    const area = hudViewport.canvas;
    for (const id of this.offscreenIds) {
      const target = hudPanels().get(id)?.target;
      const rect = this.rects[id];
      if (!target || !rect) continue;
      const shift = shiftIntoArea(rect, area);
      this.#move(target, {
        x: target.position.x + shift.x,
        y: target.position.y + shift.y,
      });
    }
    this.scheduleMeasure();
  }

  /** Lays the shown panels out in rows so none overlap. */
  async arrangeShownPanels(): Promise<void> {
    this.flushNudge();
    await tick();
    const entries = [...hudPanels().values()]
      .filter((entry) => !entry.target.attached)
      .sort(
        (a, b) =>
          LAYER_ORDER.indexOf(a.target.layer) -
          LAYER_ORDER.indexOf(b.target.layer),
      );
    const measured = entries.map((entry) => ({
      entry,
      rect: measureHudPanel(entry.element),
    }));
    const positions = arrangeInRows(
      measured.map(({ entry, rect }) => ({
        id: entry.target.id,
        width: rect.width,
        height: rect.height,
      })),
      hudViewport.canvas,
    );
    for (const { entry, rect } of measured) {
      const topLeft = positions.get(entry.target.id);
      if (!topLeft) continue;
      const { position } = entry.target;
      this.#move(entry.target, {
        x: position.x + topLeft.x - rect.left,
        y: position.y + topLeft.y - rect.top,
      });
    }
    this.scheduleMeasure();
  }

  scheduleMeasure(): void {
    if (!this.active || this.#measureFrame !== null) return;
    this.#measureFrame = requestAnimationFrame(() => {
      this.#measureFrame = null;
      if (this.active) this.#measureNow();
    });
  }

  #measureNow(): void {
    const rects: Record<string, Rect> = {};
    const homes: Record<string, Rect> = {};
    for (const [id, entry] of hudPanels()) {
      const rect = measureHudPanel(entry.element);
      rects[id] = rect;
      const { offset } = entry.target;
      if (offset && isDetached(entry.target)) {
        homes[id] = translateRect(rect, -offset.x, -offset.y);
      }
    }
    this.rects = rects;
    this.attachedHomes = homes;
  }

  #previewResize(
    gesture: Gesture,
    dx: number,
    dy: number,
    event: PointerEvent,
  ): void {
    const size = gesture.target.size;
    if (!size) return;
    // A bottom-anchored panel keeps its bottom edge, so its handle sits on top.
    const sign = gesture.target.anchor === "bottom" ? -1 : 1;
    const value = clampValue(
      gesture.startSize * resizeRatio(gesture.startRect, dx, dy * sign),
      size.min,
      size.max,
    );
    const rounded = roundLayoutSize(size.kind, value);
    const ratio = gesture.startSize > 0 ? value / gesture.startSize : 1;
    this.#preview = {
      id: gesture.target.id,
      dx: 0,
      dy: 0,
      ratio,
      size: rounded,
    };
    this.readout = {
      text:
        size.kind === "px" ? `${rounded}px` : `${Math.round(rounded * 100)}%`,
      x: event.clientX,
      y: event.clientY,
    };
  }

  #commitGesture(gesture: Gesture): void {
    const preview = this.#preview;
    if (preview.id !== gesture.target.id) return;
    if (gesture.kind === "move") {
      this.#move(gesture.target, {
        x: gesture.startPosition.x + preview.dx,
        y: gesture.startPosition.y + preview.dy,
      });
    } else if (gesture.target.size && preview.size !== null) {
      // The value the preview showed, so the result is what was seen.
      if (preview.size !== gesture.target.size.value) {
        gesture.target.resize(preview.size);
      }
    }
    this.scheduleMeasure();
  }

  #move(target: HudLayoutTarget, next: Point): void {
    const rounded = roundPoint(next);
    if (!samePoint(rounded, target.position)) target.move(rounded);
  }

  #clearPreview(): void {
    this.#preview = { id: "", dx: 0, dy: 0, ratio: 1, size: null };
    this.guides = [];
    this.readout = null;
    this.dragging = false;
  }

  #cancelGesture(): void {
    this.#endMoveAll();
    const gesture = this.#gesture;
    if (!gesture) return;
    this.#gesture = null;
    if (gesture.element.hasPointerCapture(gesture.pointerId)) {
      gesture.element.releasePointerCapture(gesture.pointerId);
    }
    this.#clearPreview();
  }

  /** Looks up the game window again, e.g. after switching monitors. */
  async loadGameRect(): Promise<void> {
    const monitor = hudViewport.monitor;
    if (!this.active || !monitor) return;
    const request = ++this.#gameRequest;
    this.gameRect = null;
    this.gameChanged = null;
    const rect = await commands.gameWindowRect();
    if (
      request !== this.#gameRequest ||
      monitor !== hudViewport.monitor ||
      !rect
    )
      return;
    const gameRect = gameRectOnMonitor(rect, monitor);
    this.gameRect = gameRect;
    this.gameChanged = frameChange(
      storedLayoutFrame(),
      frameOn(monitor, gameRect),
    );
  }

  #onKeyDown = (event: KeyboardEvent): void => {
    const element = event.target as HTMLElement | null;
    if (element?.closest("input,textarea,select")) return;
    if (event.key === "Escape") {
      event.preventDefault();
      if (this.#gesture || this.#moveAll) this.#cancelGesture();
      else if (this.selectedId) {
        this.select(null);
        (document.activeElement as HTMLElement | null)?.blur?.();
      } else this.#onFinish?.();
      return;
    }
    const step = event.shiftKey ? 10 : 1;
    const moves: Record<string, Point> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    };
    const move = moves[event.key];
    if (!move || !this.selectedId) return;
    event.preventDefault();
    this.nudge(move.x, move.y);
  };
}

export const hudEditor = new HudEditor();
