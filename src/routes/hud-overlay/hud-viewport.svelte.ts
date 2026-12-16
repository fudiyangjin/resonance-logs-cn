/** One physical window per HUD. Panel geometry never drives window placement. */
import {
  availableMonitors,
  currentMonitor,
  primaryMonitor,
  type Monitor,
  type Window as HudWindow,
} from "@tauri-apps/api/window";
import { commands } from "$lib/bindings";
import { pageMonitor, type FrameMonitor } from "$lib/hud-layout/local-frame";
import type { Rect } from "./hud-geometry";

type Destination = "current" | "primary" | "next" | { key: string };

function keyOf({ position }: Monitor): string {
  return `${position.x},${position.y}`;
}

export class HudViewport {
  monitor = $state.raw<FrameMonitor | null>(null);
  monitorCount = $state(0);
  #window: HudWindow | null = null;
  #queue = Promise.resolve();
  #displayName: string | null = null;

  get canvas(): Rect {
    const m = this.monitor;
    return {
      left: 0,
      top: 0,
      width: m ? m.width / m.scale : 0,
      height: m ? m.height / m.scale : 0,
    };
  }

  /** Called only after the old window-relative layout has been migrated. */
  attach(target: HudWindow): Promise<void> {
    this.#window = target;
    return this.refresh();
  }

  detach(): void {
    this.#window = null;
    this.monitor = null;
    this.monitorCount = 0;
    this.#displayName = null;
  }

  /** Serialize switches and display notifications. A DPR event caused by a
   * switch must observe the destination, never move us back to the old screen. */
  refresh(destination: Destination = "current"): Promise<void> {
    const target = this.#window;
    if (!target) return Promise.resolve();
    const task = this.#queue.then(() => this.#place(target, destination));
    this.#queue = task.catch(() => {});
    return task;
  }

  async #select(
    list: Monitor[],
    destination: Destination,
  ): Promise<Monitor | null> {
    if (destination === "primary") return primaryMonitor();
    if (typeof destination === "object") {
      return list.find((m) => keyOf(m) === destination.key) ?? primaryMonitor();
    }
    const current = this.monitor;
    if (!current) return (await currentMonitor()) ?? primaryMonitor();
    // Prefer the same device even if another display moved its desktop origin.
    const index = list.findIndex((m) =>
      this.#displayName
        ? m.name === this.#displayName
        : keyOf(m) === current.key,
    );
    if (index < 0) return primaryMonitor();
    return list[destination === "next" ? (index + 1) % list.length : index]!;
  }

  async #place(target: HudWindow, destination: Destination): Promise<void> {
    if (target !== this.#window) return;
    const list = await availableMonitors();
    const chosen = await this.#select(list, destination);
    if (target !== this.#window) return;
    if (!chosen) throw new Error("No monitor available for the HUD");
    const {
      position: { x, y },
      size: { width, height },
    } = chosen;
    const [position, size] = await Promise.all([
      target.outerPosition(),
      target.innerSize(),
    ]);
    if (target !== this.#window) return;
    if (
      position.x !== x ||
      position.y !== y ||
      size.width !== width ||
      size.height !== height
    ) {
      const result = await commands.setHudBounds(x, y, width, height);
      if (result.status === "error") throw new Error(result.error);
      if (target !== this.#window) return;
    }
    // Sample the page after moving. A later WebView DPR change also refreshes
    // the snapshot, without resizing a window already at the requested bounds.
    const next = pageMonitor(chosen);
    const old = this.monitor;
    this.monitorCount = list.length;
    this.#displayName = chosen.name;
    if (
      old?.key !== next.key ||
      old.width !== width ||
      old.height !== height ||
      old.scale !== next.scale
    ) {
      this.monitor = next;
    }
  }
}

export const hudViewport = new HudViewport();
