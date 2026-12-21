/** A single fixed window, spanning either the base display or the extended desktop. */
import {
  availableMonitors,
  currentMonitor,
  primaryMonitor,
  type Monitor,
  type Window as HudWindow,
} from "@tauri-apps/api/window";
import { commands } from "$lib/bindings";
import {
  layoutOwner,
  localLayout,
  saveLocalLayout,
} from "$lib/hud-layout/layouts.svelte";
import { SETTINGS } from "$lib/settings-store";
import { pageMonitor, type FrameMonitor } from "$lib/hud-layout/local-frame";
import {
  desktopBounds,
  displayId,
  displayLayout,
  extendedDisplays,
  gameDisplay,
  sameDisplayLayout,
  type HudDisplayLayout,
} from "$lib/hud-layout/displays";
import type { Rect } from "./hud-geometry";

type Destination = "current" | "primary" | "toggle" | { restore: string };
const EMPTY: Rect = { left: 0, top: 0, width: 0, height: 0 };

async function matchesBounds(win: HudWindow, rect: Rect): Promise<boolean> {
  const [pos, size] = await Promise.all([win.outerPosition(), win.innerSize()]);
  return (
    pos.x === rect.left &&
    pos.y === rect.top &&
    size.width === rect.width &&
    size.height === rect.height
  );
}

async function positionWindow(
  win: HudWindow,
  screens: Monitor[],
): Promise<void> {
  const rect = desktopBounds(screens);
  if (await matchesBounds(win, rect)) return;
  const result = await commands.setHudBounds(
    rect.left,
    rect.top,
    rect.width,
    rect.height,
  );
  if (result.status === "error") throw new Error(result.error);
  if (screens.length > 1 && !(await matchesBounds(win, rect))) {
    throw new Error("HUD could not cover the extended desktop");
  }
}

export class HudViewport {
  layout = $state.raw<(HudDisplayLayout & { monitor: FrameMonitor }) | null>(
    null,
  );
  monitorCount = $state(0);
  failedToSpan = $state(false);
  #window: HudWindow | null = null;
  #queue = Promise.resolve();
  #preferred: string | null = null;
  #owner = "";

  get monitor(): FrameMonitor | null {
    return this.layout?.monitor ?? null;
  }

  get multiScreen(): boolean {
    return (this.layout?.screens.length ?? 0) > 1;
  }

  get base(): Rect {
    return this.layout?.baseScreen.canvas ?? EMPTY;
  }

  get zoom(): number {
    return this.layout?.zoom ?? 1;
  }

  get canvas(): Rect {
    const layout = this.layout;
    if (!layout) return EMPTY;
    return {
      left: 0,
      top: 0,
      width: layout.bounds.width / layout.scale,
      height: layout.bounds.height / layout.scale,
    };
  }

  /** Called only after the restored window's original offset has been migrated. */
  async attach(target: HudWindow): Promise<void> {
    this.#window = target;
    await SETTINGS.hudDisplayLayout.start();
    await this.refresh();
  }

  detach(): void {
    this.#window = null;
    this.layout = null;
    this.monitorCount = 0;
    this.failedToSpan = false;
    this.#preferred = null;
  }

  refresh(
    destination: Destination = "current",
    beforeChange?: () => void,
  ): Promise<void> {
    const target = this.#window;
    if (!target) return Promise.resolve();
    const task = this.#queue.then(() =>
      this.#place(target, destination, beforeChange),
    );
    this.#queue = task.catch(() => {});
    return task;
  }

  async #place(
    target: HudWindow,
    destination: Destination,
    beforeChange?: () => void,
  ): Promise<void> {
    if (target !== this.#window) return;
    const list = extendedDisplays(await availableMonitors());
    if (!list.length) throw new Error("No monitor available for the HUD");
    const owner = SETTINGS.loadouts.state.activeId;
    const prefs = localLayout(owner);
    if (this.#owner !== owner) {
      this.#preferred = prefs.baseDisplayId;
      this.#owner = owner;
    }
    const reset = destination === "primary";
    const toggle = destination === "toggle";
    let multi = !reset && (toggle ? !prefs.multiScreen : prefs.multiScreen);
    // Restore the session viewport without turning its fallback screen into a preference.
    const restoring = typeof destination === "object";
    let preferred = restoring
      ? (prefs.baseDisplayId ?? destination.restore)
      : reset
        ? null
        : (multi && prefs.baseDisplayId) || this.#preferred;
    // Consult the game only on startup or first opt-in, never on a DPR refresh.
    if (!reset && (!preferred || (toggle && multi && !prefs.baseDisplayId))) {
      const game =
        list.length > 1
          ? gameDisplay(list, await commands.gameWindowRect())
          : undefined;
      const initial = game ?? (!preferred ? await currentMonitor() : null);
      if (initial) preferred = displayId(initial);
    }
    let base = list.find((m) => displayId(m) === preferred);
    if (!base) {
      const primary = await primaryMonitor();
      base =
        (primary && list.find((m) => displayId(m) === displayId(primary))) ||
        list[0]!;
    }
    if (target !== this.#window) return;
    let screens = multi ? list : [base];
    let windowScale = base.scaleFactor;
    let failed = false;
    try {
      await positionWindow(target, screens);
      if (screens.length > 1) windowScale = await target.scaleFactor();
    } catch (error) {
      if (screens.length === 1 || target !== this.#window) throw error;
      console.error("[hud-overlay] falling back to one display", error);
      screens = [base];
      multi = false;
      failed = true;
      await positionWindow(target, screens);
    }

    if (target !== this.#window) return;
    const layout = displayLayout(
      screens,
      base,
      window.devicePixelRatio,
      windowScale,
    );
    this.#preferred = preferred ?? displayId(base);
    if (owner !== SETTINGS.loadouts.state.activeId) return;
    if (
      !restoring &&
      ((multi && !prefs.baseDisplayId) || prefs.multiScreen !== multi || reset)
    ) {
      saveLocalLayout(
        {
          ...localLayout(owner),
          multiScreen: multi,
          baseDisplayId: this.#preferred,
        },
        owner,
      );
    }
    if (
      (toggle || reset) &&
      !failed &&
      (prefs.multiScreen !== multi || prefs.baseDisplayId !== this.#preferred)
    ) {
      const loadout = layoutOwner(owner);
      if (loadout?.starterPlaceholder) loadout.starterPlaceholder = false;
    }
    if (failed || toggle || reset || multi) this.failedToSpan = failed;
    this.monitorCount = list.length;
    if (sameDisplayLayout(this.layout, layout)) return;
    // Commit any pending keyboard nudge against the previous screen.
    beforeChange?.();
    this.layout = { ...layout, monitor: pageMonitor(base, layout.scale) };
  }
}

export const hudViewport = new HudViewport();
