/**
 * @file Registry of the HUD panels that are currently mounted.
 *
 * `HudPanel` registers its root element here for as long as it is mounted, in
 * and out of edit mode. The editor (selection, snapping, panel list) and the
 * HUD window fit read the same registry. One ResizeObserver reports size
 * changes to whoever subscribed.
 *
 * A panel is measured two ways. Its box is the room it takes (fixed grids,
 * minimum widths, room for more rows): screen clamping, the window fit and
 * grouping for a moved layout use it. Its ink is what it actually draws:
 * players pack panels tightly by letting their boxes overlap, so snapping,
 * guides and picking a panel by pointer use the ink.
 */
import { untrack } from "svelte";
import type { Attachment } from "svelte/attachments";
import { SvelteMap } from "svelte/reactivity";
import type { Point, Rect } from "./hud-geometry";
import { unionRects } from "./hud-geometry";
import type { HudLayoutTarget } from "./layout-target";

export type HudPanelEntry = {
  readonly target: HudLayoutTarget;
  readonly element: HTMLElement;
};

type PanelListener = (entry: HudPanelEntry) => void;

const panels = new SvelteMap<string, HudPanelEntry>();
const byElement = new Map<Element, HudPanelEntry>();
const listeners = new Set<PanelListener>();
let observer: ResizeObserver | null = null;

function notify(entry: HudPanelEntry): void {
  for (const listener of listeners) listener(entry);
}

function resizeObserver(): ResizeObserver | null {
  if (observer || typeof ResizeObserver === "undefined") return observer;
  observer = new ResizeObserver((records) => {
    for (const record of records) {
      const entry = byElement.get(record.target);
      if (entry) notify(entry);
    }
  });
  return observer;
}

/** Mounted panels in mount order. */
export function hudPanels(): ReadonlyMap<string, HudPanelEntry> {
  return panels;
}

/** Called once on mount and on every size change of a mounted panel. */
export function onHudPanelChange(listener: PanelListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Attachment for the panel root: registers it while mounted. Targets read
 * everything through getters keyed by id, so a new target object for the same
 * panel (a re-derived list item) is equivalent and does not re-register.
 *
 * Runs untracked: listeners read state while measuring (the HUD window's
 * bounds, layer visibility), and a tracked read would make every window fit
 * tear down and re-register every panel.
 */
export function registerHudPanel(
  getTarget: () => HudLayoutTarget,
): Attachment<HTMLElement> {
  return (element) =>
    untrack(() => {
      const entry: HudPanelEntry = { target: getTarget(), element };
      panels.set(entry.target.id, entry);
      byElement.set(element, entry);
      resizeObserver()?.observe(element);
      notify(entry);
      return () => {
        observer?.unobserve(element);
        byElement.delete(element);
        if (panels.get(entry.target.id) === entry) {
          panels.delete(entry.target.id);
        }
      };
    });
}

/**
 * Reports a mounted panel as changed. For panels without a box of their own,
 * whose contents can grow without the root resizing.
 */
export function remeasureHudPanel(element: Element): void {
  const entry = byElement.get(element);
  if (entry) notify(entry);
}

const CHROME_SELECTOR = ".hud-edit-chrome";

function clientRect(element: Element): Rect {
  const rect = element.getBoundingClientRect();
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
  };
}

/** The element's box, or for a box-less wrapper the union of its contents. */
function contentRect(element: Element): Rect | null {
  const rect = clientRect(element);
  if (rect.width > 0 && rect.height > 0) return rect;
  const children = [...element.children]
    .filter((child) => !child.matches(CHROME_SELECTOR))
    .map(contentRect)
    .filter((child): child is Rect => child !== null);
  return unionRects(children);
}

/**
 * The panel's box in canvas coordinates (`origin` is the window's canvas
 * position). A root without a box of its own (children positioned around an
 * anchor point) measures as the union of its contents.
 */
export function measureHudPanel(element: HTMLElement, origin: Point): Rect {
  const rect = contentRect(element) ?? {
    ...clientRect(element),
    width: 1,
    height: 1,
  };
  return {
    left: rect.left + origin.x,
    top: rect.top + origin.y,
    width: rect.width,
    height: rect.height,
  };
}

/** Edit-only scaffolding inside a panel (empty grid cells): not ink. */
const SCAFFOLD_SELECTOR = "[data-hud-scaffold]";
const NOT_INK = `${CHROME_SELECTOR},${SCAFFOLD_SELECTOR}`;
const REPLACED = new Set(["img", "svg", "canvas", "video"]);
const BORDER_SIDES = ["top", "right", "bottom", "left"] as const;

/** Whether a computed colour shows at all. */
function opaque(color: string): boolean {
  if (color === "transparent") return false;
  if (color.startsWith("rgba(")) return !/,\s*0(?:\.0+)?\)$/.test(color);
  return !/\/\s*0(?:\.0+)?\s*\)$/.test(color);
}

/** Whether an element draws its own box: a fill, an image, a border or a shadow. */
function drawsBox(style: CSSStyleDeclaration): boolean {
  return (
    opaque(style.backgroundColor) ||
    style.backgroundImage !== "none" ||
    style.boxShadow !== "none" ||
    BORDER_SIDES.some(
      (side) =>
        parseFloat(style.getPropertyValue(`border-${side}-width`)) > 0 &&
        style.getPropertyValue(`border-${side}-style`) !== "none" &&
        opaque(style.getPropertyValue(`border-${side}-color`)),
    )
  );
}

function collectInk(element: Element, range: Range, out: Rect[]): void {
  if (element.matches(NOT_INK)) return;
  const style = getComputedStyle(element);
  if (
    style.display === "none" ||
    style.visibility === "hidden" ||
    style.opacity === "0"
  ) {
    return;
  }
  if (REPLACED.has(element.localName) || drawsBox(style)) {
    out.push(clientRect(element));
    return;
  }
  for (const child of element.childNodes) {
    if (child instanceof Element) {
      collectInk(child, range, out);
    } else if (child.nodeType === Node.TEXT_NODE && child.textContent?.trim()) {
      range.selectNodeContents(child);
      const rect = range.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        out.push({
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
        });
      }
    }
  }
}

/**
 * The part of the panel that is drawn, in canvas coordinates: text, images
 * and boxes with a fill, border or shadow, without the edit chrome and
 * edit-only scaffolding. The box when nothing is drawn. Reads computed
 * styles, so it is measured when a gesture starts, not kept.
 */
export function measureHudInk(element: HTMLElement, origin: Point): Rect {
  const ink: Rect[] = [];
  collectInk(element, document.createRange(), ink);
  const rect = unionRects(ink.filter((r) => r.width > 0 && r.height > 0));
  if (!rect) return measureHudPanel(element, origin);
  return { ...rect, left: rect.left + origin.x, top: rect.top + origin.y };
}

/**
 * The topmost panel that draws something at this client point. Boxes overlap
 * where panels are packed tightly, so the topmost box is not always the panel
 * the player pointed at; null when no panel draws there.
 */
export function hudPanelUnder(x: number, y: number): HudPanelEntry | null {
  const seen = new Set<HudPanelEntry>();
  for (const element of document.elementsFromPoint(x, y)) {
    const root = element.closest(".hud-panel");
    const entry = root ? byElement.get(root) : undefined;
    if (!entry || seen.has(entry)) continue;
    seen.add(entry);
    const ink = measureHudInk(entry.element, { x: 0, y: 0 });
    if (
      x >= ink.left &&
      x <= ink.left + ink.width &&
      y >= ink.top &&
      y <= ink.top + ink.height
    ) {
      return entry;
    }
  }
  return null;
}
