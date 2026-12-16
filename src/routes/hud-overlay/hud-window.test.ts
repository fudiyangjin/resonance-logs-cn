import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Window } from "@tauri-apps/api/window";
import {
  rememberLayoutFrame,
  shareFrame,
  shareRelayout,
  storedLayoutFrame,
} from "$lib/hud-layout/local-frame";
import type { LayoutTransform } from "$lib/hud-layout/transform";
import {
  HUD_EDIT_REQUEST_EVENT,
  HUD_READY_EVENT,
  type HudStateSyncEvent,
} from "$lib/hud-overlay";
import { hudEditor } from "./edit/hud-editor.svelte";
import { migrateLegacyHudLayout } from "./hud-layout-migration";
import { hudPanels, registerHudPanel } from "./hud-panels";
import { hudViewport } from "./hud-viewport.svelte";
import { HudWindow } from "./hud-window";

const mock = vi.hoisted(() => ({
  runtime: { editing: false },
  session: {
    active: false,
    setActive(active: boolean) {
      this.active = active;
    },
  },
  setHudInputMode: vi.fn(),
  setHudBounds: vi.fn(),
  migrateHudLayout: vi.fn(),
  gameWindowRect: vi.fn(),
  transform: vi.fn<(t: LayoutTransform) => void>(),
  emit: vi.fn(),
  emitTo: vi.fn(),
  listen: vi.fn(),
  currentMonitor: vi.fn(),
  primaryMonitor: vi.fn(),
  availableMonitors: vi.fn(),
  getCurrentWindow: vi.fn(),
}));

vi.mock("@tauri-apps/api/window", () => mock);
vi.mock("@tauri-apps/api/event", () => mock);
vi.mock("@tauri-apps/api/webviewWindow", () => ({ WebviewWindow: {} }));
vi.mock("$lib/bindings", () => ({ commands: mock }));
vi.mock("$lib/settings-store", () => ({
  SETTINGS: { hudLayoutFrame: { state: {} } },
}));
vi.mock("$lib/hud-layout/walk", () => ({
  applyHudLayoutTransform: mock.transform,
}));
vi.mock("$lib/hud-domain-rules.svelte", () => ({
  isHudDomainEnabled: () => true,
}));
vi.mock("$lib/live-pull-gate", () => ({
  emitLivePullGate: (_: Window, active: boolean) =>
    mock.session.setActive(active),
}));
vi.mock("$lib/stores/live-window-sessions.svelte", () => ({
  hudOverlaySession: mock.session,
}));
vi.mock("../game-overlay/game-layout-targets", () => ({
  pinUnplacedIcons: vi.fn(),
}));
vi.mock("./hud-runtime.svelte", () => ({
  hudRuntime: mock.runtime,
  applyHudEditingState: (editing: boolean) => {
    mock.runtime.editing = editing;
  },
  setHudDomainVisible: vi.fn(),
  setHudEditLayer: vi.fn(),
}));
vi.mock("./hud-edit-session", () => ({
  beginHudEditSession: vi.fn(),
  endHudEditSession: vi.fn(),
}));

const primary = {
  name: "main",
  position: { x: 0, y: 0 },
  size: { width: 1920, height: 1080 },
  scaleFactor: 1,
};
const left = {
  name: "left",
  position: { x: -2560, y: -200 },
  size: { width: 2560, height: 1440 },
  scaleFactor: 1.25,
};
const right = {
  name: "right",
  position: { x: 1920, y: 0 },
  size: { width: 3840, height: 2160 },
  scaleFactor: 1.5,
};
const hidden = {
  visibility: { game: false, monster: false, minimap: false, damage: false },
  editing: false,
};
const display = {
  visibility: { ...hidden.visibility, game: true },
  editing: false,
};
const edit = { ...display, editing: true };

function nativeWindow() {
  let visible = false;
  let minimized = false;
  let position = { x: 125, y: 250 };
  let size = { width: 800, height: 600 };
  mock.setHudBounds.mockImplementation(
    (x: number, y: number, width: number, height: number) => {
      position = { x, y };
      size = { width, height };
      return { status: "ok" };
    },
  );
  return {
    outerPosition: async () => position,
    innerSize: async () => size,
    scaleFactor: async () => 1,
    isVisible: async () => visible,
    isMinimized: async () => minimized,
    show: vi.fn(async () => {
      visible = true;
    }),
    hide: vi.fn(async () => {
      visible = false;
    }),
    minimize: async () => {
      minimized = true;
    },
    unminimize: async () => {
      minimized = false;
    },
    setAlwaysOnTop: vi.fn(async () => {}),
    setFocus: vi.fn(async () => {}),
  };
}

let win: ReturnType<typeof nativeWindow>;
let hud: HudWindow;
beforeEach(async () => {
  vi.resetAllMocks();
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key),
    setItem: (key: string, v: string) => storage.set(key, v),
  });
  vi.stubGlobal("window", {
    devicePixelRatio: 1.25,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  vi.stubGlobal(
    "requestAnimationFrame",
    vi.fn(() => 1),
  );
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  win = nativeWindow();
  mock.getCurrentWindow.mockReturnValue(win);
  mock.emit.mockResolvedValue(undefined);
  mock.currentMonitor.mockResolvedValue(primary);
  mock.primaryMonitor.mockResolvedValue(primary);
  mock.availableMonitors.mockResolvedValue([primary, left, right]);
  mock.migrateHudLayout.mockResolvedValue({
    status: "ok",
    data: { translateMinimap: false },
  });
  mock.gameWindowRect.mockResolvedValue({
    x: 0,
    y: 0,
    width: 1920,
    height: 1080,
  });
  mock.setHudInputMode.mockResolvedValue({ status: "ok" });
  mock.session.setActive(false);
  rememberLayoutFrame({
    monitorKey: "0,0",
    width: 1920,
    height: 1080,
    game: { left: 0, top: 0, width: 1920, height: 1080 },
  });
  hud = new HudWindow(win as unknown as Window);
  await hud.initialize();
});
afterEach(() => {
  hud.dispose();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("fixed HUD", () => {
  it("migrates the restored offset and old frame once before placing the window", async () => {
    expect(mock.migrateHudLayout).toHaveBeenNthCalledWith(1, false);
    expect(mock.transform).toHaveBeenCalledBefore(mock.setHudBounds);
    expect(mock.transform.mock.calls[0]![0].point({ x: 2, y: 3 })).toEqual({
      x: 102,
      y: 203,
    });
    const frame = storedLayoutFrame()!;
    expect(frame).toMatchObject({ unit: "page", width: 1536, height: 864 });
    await migrateLegacyHudLayout();
    expect(mock.transform).toHaveBeenCalledTimes(1);
    expect(storedLayoutFrame()).toEqual(frame);
    const legacy = {
      width: 1920,
      height: 1080,
      game: { left: 0, top: 0, width: 1920, height: 1080 },
    };
    expect(
      shareRelayout(legacy, frame)?.transform.point({ x: 960, y: 540 }),
    ).toEqual({ x: 768, y: 432 });
    expect(shareRelayout(shareFrame(frame), frame)).toBeNull();
    expect(shareFrame(frame)).not.toHaveProperty("monitorKey");
  });

  it("keeps placement fixed across 100 edits, content changes and layer switches", async () => {
    const observe = vi.fn(),
      disconnect = vi.fn();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe = observe;
        unobserve = vi.fn();
        disconnect = disconnect;
      },
    );
    const box = { left: 113.5, top: 90, width: 240, height: 56 };
    const read = vi.fn(() => box);
    const element = { getBoundingClientRect: read } as unknown as HTMLElement;
    const target = {
      id: "game:buff",
      layer: "game" as const,
      label: "Buff",
      position: { x: 113.5, y: 90 },
      size: null,
      move: vi.fn(),
      resize: vi.fn(),
      reset: vi.fn(),
    };
    await hud.sync(display);
    hudEditor.scheduleMeasure();
    expect(requestAnimationFrame).not.toHaveBeenCalled();
    expect(observe).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
    for (let i = 0; i < 100; i++) {
      await hud.sync({ ...edit });
      const remove = registerHudPanel(() => target)(element);
      hudEditor.scheduleMeasure();
      hudEditor.scheduleMeasure();
      await hud.sync({ ...display });
      remove?.();
      hudEditor.scheduleMeasure();
      expect(hudPanels().size).toBe(0);
    }
    await hud.sync({
      ...display,
      visibility: { ...display.visibility, monster: true },
    });
    expect(disconnect).toHaveBeenCalledTimes(100);
    expect(requestAnimationFrame).toHaveBeenCalledTimes(100);
    expect(cancelAnimationFrame).toHaveBeenCalledTimes(100);
    expect(read).toHaveBeenCalledTimes(100);
    expect(storedLayoutFrame()?.panels).toEqual([{ at: target.position, box }]);
    expect(target.move).not.toHaveBeenCalled();
    expect(mock.setHudBounds).toHaveBeenCalledExactlyOnceWith(0, 0, 1920, 1080);
    expect(mock.setHudInputMode).toHaveBeenLastCalledWith(false);
    expect(mock.session.active).toBe(true);
    await hud.sync(hidden);
    expect(await win.isVisible()).toBe(false);
    expect(mock.session.active).toBe(false);
  });

  it("uses the page DPR after landing, handles unplug and restores the monitor by key", async () => {
    await hudViewport.refresh("next");
    expect(hudViewport.monitorCount).toBe(3);
    expect(hudViewport.canvas).toMatchObject({
      left: 0,
      top: 0,
      width: 2048,
      height: 1152,
    });
    expect(mock.setHudBounds).toHaveBeenLastCalledWith(-2560, -200, 2560, 1440);
    window.devicePixelRatio = 1.5;
    await Promise.all([hudViewport.refresh("next"), hudViewport.refresh()]);
    expect(hudViewport.canvas.width).toBe(2560);
    window.devicePixelRatio = 2;
    await hudViewport.refresh();
    expect(hudViewport.canvas.width).toBe(1920);
    expect(mock.setHudBounds).toHaveBeenCalledTimes(3);
    await hudViewport.refresh({ key: "-2560,-200" });
    expect(hudViewport.monitor?.key).toBe("-2560,-200");
    mock.availableMonitors.mockResolvedValue([primary, right]);
    await hudViewport.refresh();
    expect(hudViewport.monitor?.key).toBe("0,0");
    expect(hudViewport.monitorCount).toBe(2);
    await hudViewport.refresh("next");
    await hudViewport.refresh("primary");
    expect(mock.setHudBounds).toHaveBeenLastCalledWith(0, 0, 1920, 1080);
  });

  it("coalesces rapid toggles and cancels focus if an exit arrives during input setup", async () => {
    await Promise.all([hud.sync(edit), hud.sync(hidden), hud.sync(display)]);
    expect(win.setFocus).not.toHaveBeenCalled();
    mock.setHudInputMode.mockImplementationOnce(() => {
      void hud.sync(display);
      return { status: "ok" };
    });
    await hud.sync(edit);
    await hud.sync({ ...display });
    expect(win.setFocus).not.toHaveBeenCalled();
    expect(hudEditor.active).toBe(false);
    expect(mock.setHudInputMode).toHaveBeenLastCalledWith(false);
  });

  it("preserves a pending edit when the last layer is hidden", async () => {
    await Promise.all([
      hud.sync(edit),
      hud.sync({ visibility: hidden.visibility }),
    ]);
    expect(hudEditor.active).toBe(true);
    expect(mock.setHudInputMode).toHaveBeenLastCalledWith(true);
    await hud.finish();
    expect(await win.isVisible()).toBe(false);
  });

  it("applies a layer change during local exit without reopening the editor", async () => {
    mock.listen.mockImplementation((name, callback) => {
      if (name === HUD_READY_EVENT) callback();
    });
    mock.emitTo.mockImplementation((_, __, update: HudStateSyncEvent) =>
      hud.sync(update),
    );
    const main = await import("$lib/overlay-window-visibility.svelte");
    await main.setOverlayWindowVisible("game", true);
    await main.toggleHudEditing();
    expect(hudEditor.active).toBe(true);

    let layers: Promise<void> | undefined;
    mock.setHudInputMode.mockImplementationOnce(() => {
      layers = main.setOverlayWindowVisible("game", false);
      return { status: "ok" };
    });
    await hud.finish();
    await layers;
    expect(hudEditor.active).toBe(false);
    expect(await win.isVisible()).toBe(false);
    expect(win.setFocus).toHaveBeenCalledTimes(1);
    expect(mock.setHudInputMode).toHaveBeenLastCalledWith(false);
    expect(mock.emit).toHaveBeenCalledExactlyOnceWith(HUD_EDIT_REQUEST_EVENT, {
      editing: false,
    });
  });

  it("restores minimized windows only on explicit requests", async () => {
    await hud.sync(display);
    await hud.sync({ ...display, minimized: true });
    await hud.sync({ ...display });
    expect(await win.isMinimized()).toBe(true);
    expect(mock.session.active).toBe(false);
    await hud.sync({ ...display, minimized: false });
    expect(await win.isMinimized()).toBe(false);
    expect(mock.session.active).toBe(true);
    expect(mock.setHudBounds).toHaveBeenCalledTimes(1);
  });

  it("finishes a local edit with no visible layers and reports it to main", async () => {
    await hud.sync({ ...hidden, editing: true });
    expect(await win.isVisible()).toBe(true);
    await hud.finish();
    expect(mock.setHudInputMode).toHaveBeenLastCalledWith(false);
    expect(mock.emit).toHaveBeenCalledExactlyOnceWith(HUD_EDIT_REQUEST_EVENT, {
      editing: false,
    });
    expect(await win.isVisible()).toBe(false);
    expect(mock.session.active).toBe(false);
  });

  it("makes a minimized edit passive and restores the same session", async () => {
    await hud.sync(edit);
    await hud.sync({ visibility: edit.visibility, minimized: true });
    expect(mock.setHudInputMode).toHaveBeenLastCalledWith(false);
    expect(hudEditor.active).toBe(true);
    await hud.sync({ visibility: edit.visibility, minimized: false });
    expect(mock.setHudInputMode).toHaveBeenLastCalledWith(true);
    await hud.finish();
    expect(mock.setHudInputMode).toHaveBeenLastCalledWith(false);
  });

  it("keeps a failed startup hidden until a request can verify passive input", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const controller = new HudWindow(win as unknown as Window);
    mock.setHudInputMode.mockResolvedValue({
      status: "error",
      error: "unverified",
    });
    await controller.initialize();
    await controller.sync(display);
    expect(win.show).not.toHaveBeenCalled();
    expect(mock.session.active).toBe(false);
    mock.setHudInputMode.mockResolvedValue({ status: "ok" });
    await controller.sync({ ...display });
    expect(await win.isVisible()).toBe(true);
    expect(mock.setHudInputMode).toHaveBeenCalledBefore(win.show);
    controller.dispose();
  });

  it.each([true, false])(
    "fails closed and retries after input mode %s fails",
    async (entering) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      await hud.sync(entering ? display : edit);
      mock.setHudInputMode.mockResolvedValueOnce({
        status: "error",
        error: "style mismatch",
      });
      await hud.sync(entering ? edit : display);
      expect(await win.isVisible()).toBe(false);
      expect(hudEditor.active).toBe(false);
      expect(mock.session.active).toBe(false);
      expect(mock.emit).toHaveBeenCalledWith(HUD_EDIT_REQUEST_EVENT, {
        editing: false,
      });
      await hud.sync({ ...display });
      expect(await win.isVisible()).toBe(true);
      expect(mock.setHudInputMode).toHaveBeenLastCalledWith(false);
    },
  );
});
