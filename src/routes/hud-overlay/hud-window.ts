/** Single owner of HUD window transitions. The main window sends desired state. */
import { tick } from "svelte";
import { emit } from "@tauri-apps/api/event";
import type { Window } from "@tauri-apps/api/window";
import { commands } from "$lib/bindings";
import {
  HUD_DOMAINS,
  HUD_EDIT_REQUEST_EVENT,
  shouldShowHudWindow,
  type HudStateSyncEvent,
} from "$lib/hud-overlay";
import { emitLivePullGate } from "$lib/live-pull-gate";
import { hudOverlaySession } from "$lib/stores/live-window-sessions.svelte";
import { hudEditor } from "./edit/hud-editor.svelte";
import { beginHudEditSession, endHudEditSession } from "./hud-edit-session";
import { migrateLegacyHudLayout } from "./hud-layout-migration";
import {
  applyHudEditingState,
  hudRuntime,
  setHudDomainVisible,
} from "./hud-runtime.svelte";
import { hudViewport } from "./hud-viewport.svelte";

type HudWindowState = HudStateSyncEvent & { editing: boolean };

async function setInput(editing: boolean): Promise<void> {
  const result = await commands.setHudInputMode(editing);
  if (result.status === "error") throw new Error(result.error);
}

function endEditing(): void {
  // Snapshot the layout before Svelte removes the edit-only panels.
  try {
    hudEditor.end();
  } finally {
    applyHudEditingState(false);
    endHudEditSession();
  }
}

export class HudWindow {
  #desired: HudWindowState | null = null;
  #tail = Promise.resolve();
  #disposed = false;
  #ready = false;

  constructor(private readonly window: Window) {}

  async #prepare(): Promise<void> {
    if (!hudViewport.monitor) {
      // Older positions still need the restored window's original offset.
      await migrateLegacyHudLayout();
      if (this.#disposed) return;
      await hudViewport.attach(this.window);
    }
    await setInput(false);
    this.#ready = true;
  }

  initialize(): Promise<void> {
    this.#tail = this.#prepare().catch((error) =>
      this.#failClosed(error, null),
    );
    return this.#tail;
  }

  sync(update: HudStateSyncEvent): Promise<void> {
    if (this.#disposed) return Promise.resolve();
    // Layer updates can arrive before a pending edit transition finishes.
    const state = {
      ...update,
      editing: update.editing ?? this.#desired?.editing ?? false,
    };
    this.#desired = state;
    this.#tail = this.#tail.then(async () => {
      if (this.#desired !== state) return;
      try {
        if (!this.#ready) await this.#prepare();
        if (this.#desired === state) await this.#apply(state);
      } catch (error) {
        await this.#failClosed(error, state);
      }
    });
    return this.#tail;
  }

  async finish(): Promise<void> {
    if (!this.#desired?.editing) return;
    await this.sync({ ...this.#desired, editing: false });
    if (this.#desired && !this.#desired.editing) {
      await emit(HUD_EDIT_REQUEST_EVENT, { editing: false }).catch(
        console.error,
      );
    }
  }

  async #apply(state: HudWindowState): Promise<void> {
    const { visibility, editing } = state;
    const show = shouldShowHudWindow(visibility, editing);
    const entering = editing && !hudRuntime.editing;
    const leaving = !editing && hudRuntime.editing;
    const win = this.window;

    if (leaving) {
      await setInput(false);
      endEditing();
      await win.setAlwaysOnTop(true);
      if (this.#desired !== state) return;
    }
    for (const domain of HUD_DOMAINS) {
      setHudDomainVisible(domain, visibility[domain]);
    }
    if (!show) {
      await win.hide();
      await emitLivePullGate(win, false);
      return;
    }
    if (state.minimized) {
      // Tao can defer style changes while minimized. Leave the HWND passive
      // first so ending an edit from the main window is always safe.
      if (hudRuntime.editing) await setInput(false);
      await win.minimize();
      await emitLivePullGate(win, false);
      return;
    }

    const [visible, minimized] = await Promise.all([
      win.isVisible(),
      win.isMinimized(),
    ]);
    if (this.#desired !== state) return;
    if (visible && minimized && !entering && state.minimized !== false) return;
    if (!visible || minimized) {
      if (minimized) {
        await win.unminimize();
        await hudViewport.refresh();
        await setInput(hudRuntime.editing);
      }
      if (this.#desired !== state) return;
      if (!visible) await win.show();
    }
    if (entering) {
      if (!this.#desired?.editing) return;
      beginHudEditSession(hudViewport.layout?.baseScreen.id ?? null);
      applyHudEditingState(true);
      hudEditor.begin(() => void this.finish());
      await tick();
      // A new layer snapshot can arrive during the DOM flush. Finish enabling
      // input for the same edit session, but never focus a cancelled session.
      if (!this.#desired?.editing) return;
      await setInput(true);
      if (!this.#desired?.editing) return;
      await win.setFocus();
      void hudEditor.loadGameRect().catch(console.error);
    }
    if (
      this.#desired === state &&
      (!visible || minimized || !hudOverlaySession.active)
    ) {
      await emitLivePullGate(win, true);
    }
  }

  async #failClosed(
    error: unknown,
    failed: HudWindowState | null,
  ): Promise<void> {
    console.error("[hud-overlay] window transition failed", error);
    this.#ready = false;
    if (this.#desired?.editing === failed?.editing) this.#desired = null;
    await this.window.hide().catch(console.error);
    hudOverlaySession.setActive(false);
    await setInput(false).catch(console.error);
    if (hudRuntime.editing) {
      endEditing();
      await this.window.setAlwaysOnTop(true).catch(console.error);
    }
    await emitLivePullGate(this.window, false);
    if (!this.#desired && failed) {
      await emit(HUD_EDIT_REQUEST_EVENT, { editing: false }).catch(
        console.error,
      );
    }
  }

  dispose(): void {
    this.#disposed = true;
    this.#desired = null;
    if (hudRuntime.editing) endEditing();
    hudViewport.detach();
    void this.#tail
      .then(async () => {
        await this.window.hide();
        await setInput(false);
      })
      .catch(console.error);
  }
}
