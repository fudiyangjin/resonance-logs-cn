/**
 * @file Where the HUD window sits on its monitor.
 *
 * Panel positions are canvas coordinates: logical px from the top-left of the
 * monitor the HUD lives on. While editing, the window covers that monitor so
 * panels can go anywhere on it. Otherwise the window shrinks to the panels'
 * bounding box (plus a margin) so it covers no more of the screen than it
 * needs, and grows when a panel's content grows past it.
 *
 * Each panel's last measured box is kept as a record, also while the panel is
 * not mounted (no data right now), so panels that come and go in combat do
 * not resize the window. A record is measured again when its panel mounts,
 * resizes, moves or is rescaled (a transform change resizes nothing a
 * ResizeObserver sees), and dropped once the item behind it is gone. The
 * window only shrinks when a record is dropped, a layer is hidden or editing
 * ends; everything else can only grow it.
 *
 * The `.hud-canvas` element is translated by the window's canvas position, so
 * a window move only changes that one transform.
 */
import { untrack } from "svelte";
import {
  availableMonitors,
  currentMonitor,
  primaryMonitor,
  type Monitor,
  type getCurrentWindow,
} from "@tauri-apps/api/window";
import { commands } from "$lib/bindings";
import { HUD_DOMAINS, type HudDomain } from "$lib/hud-domain";
import {
  exceedsBounds,
  fitBounds,
  sameRect,
  shiftIntoArea,
  translateRect,
  unionRects,
  type Point,
  type Rect,
} from "./hud-geometry";
import {
  hudPanels,
  measureHudPanel,
  onHudPanelChange,
  type HudPanelEntry,
} from "./hud-panels";
import type { HudLayoutTarget } from "./layout-target";

type HudWindow = ReturnType<typeof getCurrentWindow>;

/** A monitor in physical px. */
export type HudMonitor = {
  key: string;
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
};

/** A panel's last measured box in canvas coordinates. */
type PanelRecord = { target: HudLayoutTarget; rect: Rect };

const FIT_MARGIN = 32;

export function toHudMonitor(monitor: Monitor): HudMonitor {
  return {
    key: `${monitor.position.x},${monitor.position.y}`,
    x: monitor.position.x,
    y: monitor.position.y,
    width: monitor.size.width,
    height: monitor.size.height,
    scale: monitor.scaleFactor > 0 ? monitor.scaleFactor : 1,
  };
}

/** What moves or rescales a mounted panel without resizing its box. */
function placementKey(target: HudLayoutTarget): string {
  const { position, size } = target;
  return `${position.x},${position.y},${size?.value ?? ""}`;
}

class HudViewport {
  monitor = $state.raw<HudMonitor | null>(null);
  /** The window's rect in canvas coordinates. */
  bounds = $state.raw<Rect>({ left: 0, top: 0, width: 0, height: 0 });

  #window: HudWindow | null = null;
  #isLayerVisible: (layer: HudDomain) => boolean = () => true;
  /** "monitor" while editing: the window covers the whole monitor. */
  #mode: "fit" | "monitor" = "fit";
  #records = new Map<string, PanelRecord>();
  #recordVersion = $state(0);
  /** Last seen placement of each mounted panel, to spot moves and rescales. */
  #placements = new Map<string, string>();
  #visibleLayers = "";
  /** Mounted panels to measure again on the next frame. */
  #stale = new Set<string>();
  #fitFrame: number | null = null;
  #fitAllowsShrink = false;
  #cleanup: (() => void)[] = [];

  get origin(): Point {
    return { x: this.bounds.left, y: this.bounds.top };
  }

  /** The whole monitor in canvas coordinates. */
  get canvas(): Rect {
    const monitor = this.monitor;
    if (!monitor) {
      return {
        left: 0,
        top: 0,
        width: this.bounds.width,
        height: this.bounds.height,
      };
    }
    return {
      left: 0,
      top: 0,
      width: monitor.width / monitor.scale,
      height: monitor.height / monitor.scale,
    };
  }

  async attach(
    target: HudWindow,
    isLayerVisible: (layer: HudDomain) => boolean,
  ): Promise<void> {
    this.#window = target;
    this.#isLayerVisible = isLayerVisible;
    await this.#readWindow();
    this.#cleanup.push(onHudPanelChange((entry) => this.#record(entry)));
    this.#cleanup.push(
      $effect.root(() => {
        $effect(() => this.#watchLayout());
      }),
    );
  }

  detach(): void {
    for (const stop of this.#cleanup.splice(0)) stop();
    if (this.#fitFrame !== null) cancelAnimationFrame(this.#fitFrame);
    this.#fitFrame = null;
    this.#window = null;
    this.#records.clear();
    this.#placements.clear();
    this.#stale.clear();
  }

  /** Covers the whole monitor; panels can be placed anywhere on it. */
  async expandToMonitor(monitor?: HudMonitor): Promise<void> {
    this.#mode = "monitor";
    if (monitor) this.monitor = monitor;
    else await this.#readMonitor();
    await this.#apply(this.canvas);
  }

  /**
   * Leaves edit mode's full-monitor window: records every panel shown outside
   * edit mode, placeholders included, then shrinks to them.
   */
  fitAfterEditing(): void {
    this.#records.clear();
    this.#placements.clear();
    this.#stale.clear();
    for (const entry of hudPanels().values()) {
      if (this.#isLayerVisible(entry.target.layer)) this.#record(entry);
    }
    this.#recordVersion++;
    this.#mode = "fit";
    this.#scheduleFit(true);
  }

  async moveToMonitor(monitor: HudMonitor): Promise<void> {
    this.monitor = monitor;
    if (this.#mode === "monitor") {
      await this.#apply(this.canvas);
      return;
    }
    const shift = shiftIntoArea(this.bounds, this.canvas);
    await this.#apply(translateRect(this.bounds, shift.x, shift.y));
  }

  async moveToPrimaryMonitor(): Promise<void> {
    const primary = await primaryMonitor();
    if (primary) await this.moveToMonitor(toHudMonitor(primary));
  }

  async monitors(): Promise<HudMonitor[]> {
    return (await availableMonitors()).map(toHudMonitor);
  }

  /** The monitor after the current one, wrapping around; null with one monitor. */
  async nextMonitor(): Promise<HudMonitor | null> {
    const list = await this.monitors();
    if (list.length < 2) return null;
    const index = list.findIndex((m) => m.key === this.monitor?.key);
    return list[(index + 1) % list.length] ?? null;
  }

  async useMonitorKey(key: string | null): Promise<void> {
    if (!key || key === this.monitor?.key) return;
    const monitor = (await this.monitors()).find((m) => m.key === key);
    if (monitor) await this.moveToMonitor(monitor);
  }

  /** Re-reads the monitor after a resolution or DPI change. */
  async refreshMonitor(): Promise<void> {
    await this.#readMonitor();
    if (this.monitor) await this.moveToMonitor(this.monitor);
  }

  /**
   * Reacts to layout changes outside a panel's own size: mounted panels that
   * moved or were rescaled are measured again, records whose item is gone are
   * dropped, and hiding or showing a layer refits the window.
   */
  #watchLayout(): void {
    const visibleLayers = HUD_DOMAINS.map((domain) =>
      this.#isLayerVisible(domain) ? "1" : "0",
    ).join("");
    const moved: string[] = [];
    for (const [id, entry] of hudPanels()) {
      const key = placementKey(entry.target);
      const previous = this.#placements.get(id);
      if (previous !== undefined && previous !== key) moved.push(id);
      this.#placements.set(id, key);
    }
    void this.#recordVersion;
    const gone = [...this.#records].filter(
      ([, record]) => record.target.exists === false,
    );

    untrack(() => {
      for (const [id] of gone) {
        this.#records.delete(id);
        this.#placements.delete(id);
      }
      const layersChanged = visibleLayers !== this.#visibleLayers;
      this.#visibleLayers = visibleLayers;
      for (const id of moved) this.#stale.add(id);
      if (moved.length > 0 || gone.length > 0 || layersChanged) {
        this.#scheduleFit(gone.length > 0 || layersChanged);
      }
    });
  }

  #scheduleFit(allowShrink: boolean): void {
    if (this.#mode === "monitor" || !this.#window || !this.monitor) {
      this.#stale.clear();
      return;
    }
    this.#fitAllowsShrink ||= allowShrink;
    if (this.#fitFrame !== null) return;
    this.#fitFrame = requestAnimationFrame(() => {
      this.#fitFrame = null;
      const allow = this.#fitAllowsShrink;
      this.#fitAllowsShrink = false;
      for (const id of this.#stale) {
        const entry = hudPanels().get(id);
        if (entry) this.#measure(entry);
      }
      this.#stale.clear();
      void this.#fit(allow);
    });
  }

  #measure(entry: HudPanelEntry): Rect {
    const rect = measureHudPanel(entry.element, this.origin);
    this.#records.set(entry.target.id, { target: entry.target, rect });
    return rect;
  }

  /** A panel mounted, resized or asked to be measured again. */
  #record(entry: HudPanelEntry): void {
    const isNew = !this.#records.has(entry.target.id);
    const rect = this.#measure(entry);
    if (isNew) this.#recordVersion++;
    if (
      this.#mode === "fit" &&
      this.#isLayerVisible(entry.target.layer) &&
      exceedsBounds(rect, this.bounds)
    ) {
      this.#scheduleFit(false);
    }
  }

  async #fit(allowShrink: boolean): Promise<void> {
    if (this.#mode === "monitor") return;
    const rects = [...this.#records.values()]
      .filter(({ target }) => this.#isLayerVisible(target.layer))
      .map(({ rect }) => rect);
    const content = unionRects(rects);
    if (!content) return;
    let next = fitBounds(content, FIT_MARGIN, this.canvas);
    // Nothing left on this monitor: keep the window where it is.
    if (!next) return;
    if (!allowShrink) {
      next =
        fitBounds(unionRects([this.bounds, next])!, 0, this.canvas) ?? next;
    }
    if (sameRect(next, this.bounds)) return;
    await this.#apply(next);
  }

  async #apply(next: Rect): Promise<void> {
    const monitor = this.monitor;
    const target = this.#window;
    if (!monitor || !target) return;
    const x = Math.round(monitor.x + next.left * monitor.scale);
    const y = Math.round(monitor.y + next.top * monitor.scale);
    const width = Math.max(1, Math.round(next.width * monitor.scale));
    const height = Math.max(1, Math.round(next.height * monitor.scale));
    this.bounds = {
      left: (x - monitor.x) / monitor.scale,
      top: (y - monitor.y) / monitor.scale,
      width: width / monitor.scale,
      height: height / monitor.scale,
    };
    const result = await commands.setHudBounds(x, y, width, height);
    if (result.status === "error") {
      console.error(
        "[hud-overlay] failed to place the HUD window",
        result.error,
      );
    }
  }

  async #readMonitor(): Promise<void> {
    const monitor = await currentMonitor();
    if (monitor) this.monitor = toHudMonitor(monitor);
  }

  async #readWindow(): Promise<void> {
    const target = this.#window;
    if (!target) return;
    const [monitor, position, size, scaleFactor] = await Promise.all([
      currentMonitor(),
      target.outerPosition(),
      target.innerSize(),
      target.scaleFactor(),
    ]);
    if (!monitor) {
      // Without a monitor the window itself is the canvas, as before.
      this.monitor = null;
      const scale = scaleFactor > 0 ? scaleFactor : 1;
      this.bounds = {
        left: 0,
        top: 0,
        width: size.width / scale,
        height: size.height / scale,
      };
      return;
    }
    const hudMonitor = toHudMonitor(monitor);
    this.monitor = hudMonitor;
    this.bounds = {
      left: (position.x - hudMonitor.x) / hudMonitor.scale,
      top: (position.y - hudMonitor.y) / hudMonitor.scale,
      width: size.width / hudMonitor.scale,
      height: size.height / hudMonitor.scale,
    };
  }
}

export const hudViewport = new HudViewport();
