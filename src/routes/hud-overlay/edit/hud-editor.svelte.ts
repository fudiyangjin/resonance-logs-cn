/**
 * @file HUD layout editor: selection, drag, resize, snapping, keyboard nudges,
 * moving the whole layout and following the game window.
 *
 * Gestures only move a preview (`previewFor`, `groupOffset`); the settings are
 * written once when a gesture ends, and only when the rounded value actually
 * changed. Panels snap and are picked by what they draw (their ink) and stay
 * on the monitor by their box, since tightly packed boxes overlap.
 * In single-screen mode moving the whole layout offsets all profiles.
 * Following the game window moves and scales
 * it with the same transform an imported share's layout goes through.
 * Keyboard nudges are merged and written after a short pause. The geometry and
 * snapping rules are pure functions (`hud-geometry`, `hud-snap`) so they are
 * unit tested; this class only holds the state between pointer events.
 */
import { tick } from "svelte";
import { SvelteMap } from "svelte/reactivity";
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
import { canvasRect, screenAt, type HudScreen } from "$lib/hud-layout/displays";
import {
  movePanel,
  panelPlacement,
  portableBox,
  resetPanel,
} from "../hud-placement";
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

// Hit testing stays in client pixels. Editor geometry uses logical canvas units.
function panelBox(element: HTMLElement): Rect {
  return canvasRect(measureHudPanel(element), hudViewport.zoom);
}

function inkBox(element: HTMLElement): Rect {
  return canvasRect(measureHudInk(element), hudViewport.zoom);
}

function pointerScreen(event: PointerEvent) {
  const layout = hudViewport.layout;
  return (
    layout &&
    screenAt(layout, {
      x: event.clientX / layout.zoom,
      y: event.clientY / layout.zoom,
    })
  );
}

function dragGrip(rect: Rect, target: HudLayoutTarget, screen: HudScreen) {
  const grip = panelGrip(rect);
  // Keep both the edit handle and a saved secondary bottom anchor on screen.
  if (screen !== hudViewport.layout?.baseScreen && target.anchor === "bottom") {
    grip.height = rect.height;
  }
  return grip;
}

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
  screen: HudScreen;
  lines: Map<HudScreen, SnapLine[]>;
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
  screen: HudScreen;
  members: Map<string, { target: HudLayoutTarget; position: Point }> | null;
  lines: SnapLine[];
  started: boolean;
};

class HudEditor {
  selectedId = $state<string | null>(null);
  snap = $state(true);
  dock = $state<"top" | "bottom">("top");
  /** Game client area relative to the base display, as used by share frames. */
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

  get gameOutline(): Rect | null {
    const base = hudViewport.base;
    return this.gameRect && translateRect(this.gameRect, base.left, base.top);
  }

  previewFor(id: string): HudPanelPreview | null {
    const offset = this.groupOffset;
    if (offset && this.#moveAll?.members?.has(id)) {
      return { dx: offset.x, dy: offset.y, ratio: 1, size: null };
    }
    const preview = this.#preview;
    return preview.id === id ? preview : null;
  }

  /** Panels whose box is (almost) entirely off the monitor. Panels on the
   * game's own UI go where the game window puts them. */
  get offscreenIds(): string[] {
    const panels = hudPanels();
    return Object.entries(this.rects)
      .filter(([id, rect]) => {
        const target = panels.get(id)?.target;
        if (!target) return false;
        const { screen, secondary } = panelPlacement(target);
        return (
          screen &&
          (!target.attached || secondary) &&
          isMostlyOutside(rect, screen.canvas)
        );
      })
      .map(([id]) => id);
  }

  /** Panels moved off their place on the game's UI (`isDetached`). */
  get detachedIds(): string[] {
    const panels = hudPanels();
    return Object.keys(this.rects).filter((id) => {
      const target = panels.get(id)?.target;
      return (
        !!target?.attached &&
        (isDetached(target) || panelPlacement(target).secondary)
      );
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

    this.flushNudge();
    const screen = pointerScreen(event);
    if (!screen) return;
    const members = hudViewport.multiScreen
      ? new SvelteMap<string, { target: HudLayoutTarget; position: Point }>()
      : null;
    const entries = members
      ? [...hudPanels().values()].filter(({ target }) => {
          const placement = panelPlacement(target);
          if (
            placement.screen !== screen ||
            (target.attached && !placement.secondary)
          )
            return false;
          members.set(target.id, { target, position: placement.position });
          return true;
        })
      : this.#movablePanels();
    const box = unionRects(entries.map((entry) => panelBox(entry.element)));
    const ink = unionRects(entries.map((entry) => inkBox(entry.element)));
    if (!box || !ink) return;
    event.preventDefault();
    const element = document.documentElement;
    element.setPointerCapture(event.pointerId);
    element.addEventListener("pointermove", this.#onMoveAllMove);
    element.addEventListener("pointerup", this.#onMoveAllUp);
    element.addEventListener("pointercancel", this.#onMoveAllCancel);
    const lines = this.#screenLines(screen);
    this.#moveAll = {
      element,
      screen,
      members,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      start: {
        keep: intersectRects(box, screen.canvas) ?? panelGrip(box),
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
    resetPanel(target);
    this.scheduleMeasure();
  }

  /** Keeps the layout as it is and takes the game window as it is now. */
  dismissGameChanged(): void {
    this.#rememberLayout(true);
    this.gameChanged = null;
  }

  #screenLines(screen: HudScreen): SnapLine[] {
    const lines = centreSnapLines(screen.canvas);
    const game = this.gameOutline;
    if (game && intersectRects(game, screen.canvas))
      lines.push(...rectSnapLines(game));
    return lines;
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
    const layout = hudViewport.layout;
    const placement = panelPlacement(target);
    if (!layout || !placement.screen) return;
    this.focusPanel(target.id);
    element.setPointerCapture(event.pointerId);

    const startRect = panelBox(element);
    const startInk = inkBox(element);
    const lines = new Map(layout.screens.map((s) => [s, this.#screenLines(s)]));
    for (const entry of hudPanels().values()) {
      if (entry.target.id === target.id) continue;
      const { screen } = panelPlacement(entry.target);
      if (screen)
        lines.get(screen)!.push(...rectSnapLines(inkBox(entry.element)));
    }
    if (target.attached && target.offset) {
      const box = portableBox(target, startInk);
      lines
        .get(layout.baseScreen)!
        .push(
          ...rectSnapLines(
            translateRect(
              box,
              hudViewport.base.left - target.offset.x,
              hudViewport.base.top - target.offset.y,
            ),
          ),
        );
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
      startPosition: { ...placement.position },
      screen: placement.screen,
      startSize: target.size?.value ?? 1,
      lines,
      started: false,
    };
  }

  pointerMove(event: PointerEvent): void {
    const gesture = this.#gesture;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const dx = (event.clientX - gesture.startX) / hudViewport.zoom;
    const dy = (event.clientY - gesture.startY) / hudViewport.zoom;
    if (!gesture.started) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      gesture.started = true;
      this.dragging = true;
    }
    if (gesture.kind === "resize") {
      this.#previewResize(gesture, dx, dy, event);
      return;
    }

    gesture.screen = pointerScreen(event) ?? gesture.screen;
    const moved = this.#dragDelta(
      {
        keep: dragGrip(gesture.startRect, gesture.target, gesture.screen),
        ink: gesture.startInk,
      },
      gesture.lines.get(gesture.screen) ?? [],
      gesture.screen.canvas,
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
    area: Rect,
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
    const shift = shiftIntoArea(translateRect(start.keep, dx, dy), area);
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
    const dx = (event.clientX - gesture.startX) / hudViewport.zoom;
    const dy = (event.clientY - gesture.startY) / hudViewport.zoom;
    if (!gesture.started) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      gesture.started = true;
      this.dragging = true;
    }
    this.groupOffset = this.#dragDelta(
      gesture.start,
      gesture.lines,
      gesture.screen.canvas,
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
    if (!gesture.started || !offset) return;
    if (!gesture.members) return this.#moveEverything(offset);
    for (const { target, position } of gesture.members.values()) {
      movePanel(
        target,
        { x: position.x + offset.x, y: position.y + offset.y },
        gesture.screen,
      );
    }
    this.scheduleMeasure();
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
      if (box)
        panels.push({
          at: { ...target.position },
          box: portableBox(target, box),
        });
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
    const { screen } = panelPlacement(entry.target);
    if (base && screen) {
      const shift = shiftIntoArea(
        dragGrip(translateRect(base, nextDx, nextDy), entry.target, screen),
        screen.canvas,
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
    const { position, screen } = panelPlacement(target);
    if (screen)
      movePanel(
        target,
        {
          x: position.x + preview.dx,
          y: position.y + preview.dy,
        },
        screen,
      );
    this.scheduleMeasure();
  }

  resetSelected(): void {
    const target = this.selectedId
      ? hudPanels().get(this.selectedId)?.target
      : undefined;
    if (!target) return;
    this.flushNudge();
    resetPanel(target);
    this.scheduleMeasure();
  }

  /** Moves every panel that is off the monitor back fully onto it. */
  moveOffscreenIntoView(): void {
    this.flushNudge();
    for (const id of this.offscreenIds) {
      const target = hudPanels().get(id)?.target;
      const rect = this.rects[id];
      if (!target || !rect) continue;
      const { screen, position } = panelPlacement(target);
      if (!screen) continue;
      const shift = shiftIntoArea(rect, screen.canvas);
      movePanel(
        target,
        { x: position.x + shift.x, y: position.y + shift.y },
        screen,
      );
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
      rect: panelBox(entry.element),
    }));
    const positions = arrangeInRows(
      measured.map(({ entry, rect }) => ({
        id: entry.target.id,
        width: rect.width,
        height: rect.height,
      })),
      hudViewport.base,
    );
    for (const { entry, rect } of measured) {
      const topLeft = positions.get(entry.target.id);
      if (!topLeft) continue;
      const { position, screen } = panelPlacement(entry.target);
      if (screen)
        movePanel(
          entry.target,
          {
            x: position.x + topLeft.x - rect.left,
            y: position.y + topLeft.y - rect.top,
          },
          screen,
        );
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
      const rect = panelBox(entry.element);
      rects[id] = rect;
      const { offset } = entry.target;
      if (
        offset &&
        (isDetached(entry.target) || panelPlacement(entry.target).secondary)
      ) {
        homes[id] = translateRect(
          portableBox(entry.target, rect),
          hudViewport.base.left - offset.x,
          hudViewport.base.top - offset.y,
        );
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
      x: event.clientX / hudViewport.zoom,
      y: event.clientY / hudViewport.zoom,
    };
  }

  #commitGesture(gesture: Gesture): void {
    const preview = this.#preview;
    if (preview.id !== gesture.target.id) return;
    if (gesture.kind === "move") {
      movePanel(
        gesture.target,
        {
          x: gesture.startPosition.x + preview.dx,
          y: gesture.startPosition.y + preview.dy,
        },
        gesture.screen,
      );
    } else if (gesture.target.size && preview.size !== null) {
      // The value the preview showed, so the result is what was seen.
      if (preview.size !== gesture.target.size.value) {
        gesture.target.resize(preview.size);
      }
    }
    this.scheduleMeasure();
  }

  prepareDisplayChange(): void {
    this.#cancelGesture();
    this.flushNudge();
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
