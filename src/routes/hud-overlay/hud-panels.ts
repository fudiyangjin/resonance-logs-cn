/**
 * @file Registry of the HUD panels that are currently mounted.
 *
 * `HudPanel` registers its root element here for as long as it is mounted, in
 * and out of edit mode. The editor (selection, snapping, panel list) and the
 * HUD window fit read the same registry. One ResizeObserver reports size
 * changes to whoever subscribed.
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
 */
export function registerHudPanel(
  getTarget: () => HudLayoutTarget,
): Attachment<HTMLElement> {
  return (element) => {
    const entry: HudPanelEntry = { target: untrack(getTarget), element };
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
  };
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
