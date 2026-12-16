import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Window } from "@tauri-apps/api/window";
import {
  currentLayoutFrame,
  rememberLayoutFrame,
  shareFrame,
  shareRelayout,
  storedLayoutFrame,
} from "$lib/hud-layout/local-frame";
import { groupPanels, type LayoutTransform } from "$lib/hud-layout/transform";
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
import type { HudLayoutTarget } from "./layout-target";
import type { HudDisplayPreferences } from "$lib/hud-layout/displays";
import {
  clearLayerPlacements,
  movePanel,
  panelPlacement,
  portableBox,
} from "./hud-placement";

const mock = vi.hoisted(() => ({
  runtime: { editing: false },
  profile: "first",
  prefs: {
    multiScreen: false,
    baseDisplayId: null,
    placements: {},
  } as HudDisplayPreferences,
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
  getByLabel: vi.fn(),
  monitorFromPoint: vi.fn(),
}));

vi.mock("@tauri-apps/api/window", () => mock);
vi.mock("@tauri-apps/api/event", () => mock);
vi.mock("@tauri-apps/api/webviewWindow", () => ({ WebviewWindow: mock }));
vi.mock("$lib/bindings", () => ({ commands: mock }));
vi.mock("$lib/settings-store", () => ({
  SETTINGS: {
    hudLayoutFrame: { state: {} },
    hudDisplayLayout: { state: mock.prefs, start: vi.fn() },
    monsterMonitor: { state: { mirroredProfileId: "monster" } },
  },
}));
vi.mock("$lib/skill-monitor-profile.svelte", () => ({
  activeProfile: () => ({ id: mock.profile }),
}));
vi.mock("$lib/skill-damage-profile.svelte", () => ({
  activeSkillDamageProfile: () => ({ id: mock.profile }),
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
    scaleFactor: vi.fn(async () => 1),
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
function testPanel(id = "game:test"): HudLayoutTarget {
  return {
    id,
    label: id,
    layer: "game",
    position: { x: 100, y: 80 },
    size: null,
    move: vi.fn(),
    reset: vi.fn(),
    resize: vi.fn(),
  };
}

function editorDom() {
  const listeners = new Map<string, (e: PointerEvent) => void>();
  const root = {
    closest: () => null,
    setPointerCapture: vi.fn(),
    hasPointerCapture: () => false,
    addEventListener: (name: string, fn: (e: PointerEvent) => void) =>
      listeners.set(name, fn),
    removeEventListener: (name: string) => listeners.delete(name),
  };
  vi.stubGlobal("document", {
    documentElement: root,
    elementsFromPoint: () => [],
    createRange: () => ({}),
  });
  vi.stubGlobal("getComputedStyle", () => ({}));
  const event = (clientX: number, clientY: number, element: unknown = root) =>
    ({
      button: 0,
      pointerId: 1,
      target: root,
      currentTarget: element,
      clientX,
      clientY,
      altKey: true,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    }) as unknown as PointerEvent;
  function mount(target: HudLayoutTarget, height = 40) {
    const element = {
      ...root,
      focus: vi.fn(),
      localName: "img",
      matches: () => false,
      getBoundingClientRect: () => {
        const { x, y } = panelPlacement(target).position;
        const scale = hudViewport.zoom;
        return {
          left: x * scale,
          top: (target.anchor === "bottom" ? y - height : y) * scale,
          width: 100 * scale,
          height: height * scale,
        };
      },
    } as unknown as HTMLElement;
    const remove = registerHudPanel(() => target)(element);
    return { element, remove };
  }
  return { listeners, event, mount };
}
beforeEach(async () => {
  vi.resetAllMocks();
  mock.profile = "first";
  Object.assign(mock.prefs, {
    multiScreen: false,
    baseDisplayId: null,
    placements: {},
  });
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

  it("exports the same base frame and grouping when a panel moves to a mixed-DPI screen", async () => {
    mock.getByLabel.mockResolvedValue(win);
    mock.monitorFromPoint.mockResolvedValue(primary);
    const single = shareFrame(await currentLayoutFrame());
    expect(single?.width).toBe(1536);
    await hudViewport.refresh("toggle");
    expect(shareFrame(await currentLayoutFrame())).toEqual(single);
    expect(mock.monitorFromPoint).toHaveBeenCalledTimes(1);
    const target = testPanel();
    movePanel(target, { x: 300, y: 200 }, hudViewport.layout!.screens[1]!);
    const box = portableBox(target, {
      left: 299.9999,
      top: 200.0001,
      width: 99.9999,
      height: 40.0001,
    });
    expect(box).toEqual({ left: 100, top: 80, width: 100, height: 40 });
    expect(
      groupPanels([
        { at: target.position, box },
        { at: { x: 220, y: 80 }, box: { ...box, left: 220 } },
      ]),
    ).toHaveLength(1);
  });

  it("exports exact anchor edges for readers with the original strict grouping threshold", async () => {
    const base = { ...primary, scaleFactor: 1.5 };
    mock.availableMonitors.mockResolvedValue([base, left]);
    win.scaleFactor.mockResolvedValue(1.25);
    await hudViewport.refresh("toggle");
    const target = {
      ...testPanel(),
      position: { x: 120, y: 350 },
      anchor: "bottom" as const,
    };
    const { position } = panelPlacement(target);
    // CSS layout rounds the fractional base origin down to 1/64 px.
    const box = portableBox(target, {
      left: Math.floor(position.x * 64) / 64,
      top: Math.floor(position.y * 64) / 64 - 36,
      width: 220,
      height: 36,
    });
    expect(box).toEqual({ left: 120, top: 314, width: 220, height: 36 });
  });

  it("spans all physical displays, preserves the base's pixel size and handles unplug", async () => {
    await hudViewport.refresh("toggle");
    expect(hudViewport.monitorCount).toBe(3);
    expect(mock.setHudBounds).toHaveBeenLastCalledWith(-2560, -200, 8320, 2360);
    expect(hudViewport.base).toEqual({
      left: 2048,
      top: 160,
      width: 1536,
      height: 864,
    });
    win.scaleFactor.mockResolvedValue(1.5);
    window.devicePixelRatio = 1.875;
    await hudViewport.refresh();
    expect(hudViewport.zoom).toBeCloseTo(1 / 1.5);
    expect(hudViewport.base.width).toBe(1536);
    expect(mock.setHudBounds).toHaveBeenCalledTimes(2);
    await hud.sync(edit);
    await hud.finish();
    expect(mock.setHudBounds).toHaveBeenCalledTimes(2);
    mock.availableMonitors.mockResolvedValue([primary]);
    await hudViewport.refresh();
    expect(hudViewport.multiScreen).toBe(false);
    expect(mock.prefs.multiScreen).toBe(true);
    mock.availableMonitors.mockResolvedValue([primary, right]);
    await hudViewport.refresh();
    expect(hudViewport.multiScreen).toBe(true);
    await hudViewport.refresh("primary");
    expect(mock.prefs.multiScreen).toBe(false);
    expect(hudViewport.monitor?.key).toBe("0,0");
  });

  it("skips duplicate notifications even when monitors are reordered", async () => {
    const prepare = vi.fn();
    const single = hudViewport.monitor;
    await hudViewport.refresh("current", prepare);
    expect(hudViewport.monitor).toBe(single);
    await hudViewport.refresh("toggle");
    const spanning = hudViewport.layout;
    mock.availableMonitors.mockResolvedValue([right, primary, left]);
    await hudViewport.refresh("current", prepare);
    expect(prepare).not.toHaveBeenCalled();
    expect(hudViewport.layout).toBe(spanning);

    // Only the left screen shrinks. The desktop bounds and base are unchanged.
    const shorter = { ...left, size: { width: 2560, height: 1080 } };
    mock.availableMonitors.mockResolvedValue([primary, shorter, right]);
    await hudViewport.refresh("current", prepare);
    expect(prepare).toHaveBeenCalledOnce();
    expect(hudViewport.layout).not.toBe(spanning);
    expect(mock.setHudBounds).toHaveBeenCalledTimes(2);
  });

  it("selects the game once, keeps that base across toggles and restores it on reconnect", async () => {
    mock.gameWindowRect.mockResolvedValue({
      x: -2200,
      y: 0,
      width: 1600,
      height: 900,
    });
    await hudViewport.refresh("toggle");
    expect(mock.prefs.baseDisplayId).toBe("left");
    mock.gameWindowRect.mockResolvedValue({
      x: 2000,
      y: 0,
      width: 1600,
      height: 900,
    });
    await hudViewport.refresh("toggle");
    await hudViewport.refresh("toggle");
    expect(hudViewport.monitor?.key).toBe("-2560,-200");
    mock.availableMonitors.mockResolvedValue([primary, right]);
    await hudViewport.refresh();
    expect(hudViewport.monitor?.key).toBe("0,0");
    mock.availableMonitors.mockResolvedValue([primary, left, right]);
    await hudViewport.refresh();
    expect(hudViewport.monitor?.key).toBe("-2560,-200");
  });

  it("falls back to the base on rejected desktop bounds", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mock.setHudBounds.mockResolvedValueOnce({
      status: "error",
      error: "rejected",
    });
    await hudViewport.refresh("toggle");
    expect(hudViewport.failedToSpan).toBe(true);
    expect(hudViewport.multiScreen).toBe(false);
    expect(hudViewport.base.left).toBe(0);
    expect(mock.prefs.multiScreen).toBe(false);
  });

  it("uses the game centre on single-screen startup and the restored screen without a game", async () => {
    const { HudViewport } = await import("./hud-viewport.svelte");
    const view = new HudViewport();
    mock.gameWindowRect.mockResolvedValue({
      x: 1800,
      y: 0,
      width: 1600,
      height: 900,
    });
    await view.attach(win as unknown as Window);
    expect(view.monitor?.key).toBe("1920,0");
    view.detach();
    mock.gameWindowRect.mockResolvedValue(null);
    mock.currentMonitor.mockResolvedValue(left);
    await view.attach(win as unknown as Window);
    expect(view.monitor?.key).toBe("-2560,-200");
    view.detach();
  });

  it("keeps side placements local to a profile and restores them after unplug or toggling", async () => {
    const target = testPanel();
    await hudViewport.refresh("toggle");
    const side = hudViewport.layout!.screens[1]!;
    movePanel(target, { x: 300, y: 250 }, side);
    expect(target.move).not.toHaveBeenCalled();
    expect(panelPlacement(target).position).toEqual({ x: 300, y: 250 });
    expect(
      portableBox(target, { left: 296, top: 246, width: 40, height: 40 }),
    ).toEqual({ left: 96, top: 76, width: 40, height: 40 });
    mock.profile = "other";
    expect(panelPlacement(target).secondary).toBe(false);
    clearLayerPlacements("game");
    mock.profile = "first";
    mock.availableMonitors.mockResolvedValue([primary, right]);
    await hudViewport.refresh();
    expect(panelPlacement(target).secondary).toBe(false);
    mock.availableMonitors.mockResolvedValue([primary, left, right]);
    await hudViewport.refresh();
    expect(panelPlacement(target).position).toEqual({ x: 300, y: 250 });
    await hudViewport.refresh("toggle");
    expect(panelPlacement(target).position).toEqual(target.position);
    await hudViewport.refresh("toggle");
    expect(panelPlacement(target).secondary).toBe(true);
    await hudViewport.refresh("toggle");
    movePanel(target, { x: 190, y: 144 }, hudViewport.layout!.baseScreen);
    expect(target.move).toHaveBeenCalledWith({ x: 190, y: 144 });
    expect(mock.prefs.placements).toEqual({});
  });

  it("temporarily falls back when the side screen shrinks or the base DPI grows", async () => {
    const target = testPanel();
    const side = { ...right, size: { width: 2560, height: 1440 } };
    window.devicePixelRatio = 1;
    mock.availableMonitors.mockResolvedValue([primary, side]);
    await hudViewport.refresh("toggle");
    const position = { x: 4020, y: 376 };
    movePanel(target, position, hudViewport.layout!.screens[1]!);
    expect(panelPlacement(target).position).toEqual(position);

    for (const screens of [
      [primary, { ...side, size: primary.size }],
      [{ ...primary, scaleFactor: 1.5 }, side],
    ]) {
      mock.availableMonitors.mockResolvedValue(screens);
      await hudViewport.refresh();
      expect(panelPlacement(target)).toMatchObject({
        position: target.position,
        secondary: false,
      });
      mock.availableMonitors.mockResolvedValue([primary, side]);
      await hudViewport.refresh();
      expect(panelPlacement(target).position).toEqual(position);
    }
    expect(target.move).not.toHaveBeenCalled();
  });

  it("allows a bottom anchor on the lower edge but rejects an offscreen top anchor", async () => {
    await hudViewport.refresh("toggle");
    await hud.sync(edit);
    const side = hudViewport.layout!.screens[1]!;
    const target = { ...testPanel(), anchor: "bottom" as const };
    movePanel(target, { x: 300, y: 1080 }, side);
    const { mount, event } = editorDom();
    const { element, remove } = mount(target, 80);
    try {
      hudEditor.pointerDown(target, event(305, 1010, element));
      hudEditor.pointerMove(event(305, 1151));
      hudEditor.pointerUp(event(305, 1151));
      expect(panelPlacement(target).position.y).toBe(side.canvas.height);
      expect(panelPlacement({ ...target, anchor: "top" }).secondary).toBe(
        false,
      );
    } finally {
      remove?.();
    }
  });

  it("drags under mixed DPI, nudges and moves only the visible group on the starting screen", async () => {
    win.scaleFactor.mockResolvedValue(1.25);
    await hudViewport.refresh("toggle");
    await hud.sync(edit);
    const { mount, event, listeners } = editorDom();
    const target = testPanel(),
      other = testPanel("game:other");
    const a = mount(target),
      b = mount(other);
    try {
      const start = panelPlacement(target).position;
      hudEditor.pointerDown(
        target,
        event((start.x + 5) * 0.8, (start.y + 5) * 0.8, a.element),
      );
      hudEditor.pointerMove(event(244, 164));
      expect(mock.prefs.placements).toEqual({});
      hudEditor.pointerUp(event(244, 164));
      expect(panelPlacement(target).position).toEqual({ x: 300, y: 200 });
      hudEditor.nudge(10, 1);
      hudEditor.flushNudge();
      expect(panelPlacement(target).position).toEqual({ x: 310, y: 201 });
      hudEditor.canvasPointerDown(event(40, 40));
      listeners.get("pointermove")!(event(80, 120));
      expect(hudEditor.previewFor(target.id)).toMatchObject({
        dx: 50,
        dy: 100,
      });
      expect(hudEditor.previewFor(other.id)).toBeNull();
      listeners.get("pointerup")!(event(80, 120));
      expect(panelPlacement(target).position).toEqual({ x: 360, y: 301 });
      expect(other.move).not.toHaveBeenCalled();
      expect(target.move).not.toHaveBeenCalled();
      expect(mock.transform).toHaveBeenCalledTimes(1);
      await hud.finish();
      expect(storedLayoutFrame()?.panels?.[0]).toEqual({
        at: target.position,
        box: { left: 100, top: 80, width: 100, height: 40 },
      });
      expect(mock.setHudBounds).toHaveBeenCalledTimes(2);
    } finally {
      a.remove?.();
      b.remove?.();
    }
  });

  it("keeps a detached teammate grid's home and clears its placement on reattach", async () => {
    await hudViewport.refresh("toggle");
    await hud.sync(edit);
    const target = {
      ...testPanel("monster:teammateCdSlots:party"),
      layer: "monster" as const,
      attached: true,
      offset: { x: 4, y: 2 },
    };
    const { remove } = editorDom().mount(target);
    try {
      movePanel(target, { x: 50, y: 44 }, hudViewport.layout!.screens[1]!);
      expect(target.move).not.toHaveBeenCalled();
      expect(panelPlacement(target).secondary).toBe(true);
      hudEditor.reattach(target.id);
      expect(target.reset).toHaveBeenCalledOnce();
      expect(panelPlacement(target).secondary).toBe(false);
    } finally {
      remove?.();
    }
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
