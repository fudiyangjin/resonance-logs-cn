import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { MonitoringSettingsState } from "./settings-store";

type Snapshot = Record<string, unknown>;
type Listener = (event: { payload: unknown }) => void;

// Reloading a WebView creates a fresh frontend but keeps the Rust store
// collection alive. The in-memory state and disk must agree after a failure.
const app = vi.hoisted(() => ({
  label: "main",
  fail: "",
  readFailure: "",
  disk: {} as Record<string, Snapshot>,
  state: {} as Record<string, Snapshot>,
  events: new Map<string, Listener>(),
  frontEndWrites: [] as string[],
  commits: [] as string[],
  opened: [] as string[],
  backup: vi.fn(async () => ({ status: "ok", data: "backup-folder" })),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: async (name: string, listener: Listener) => {
    app.events.set(name, listener);
    return () => app.events.delete(name);
  },
  emit: async (name: string, payload: unknown) =>
    app.events.get(name)?.({ payload }),
}));
vi.mock("@tauri-apps/api/webviewWindow", () => ({
  getCurrentWebviewWindow: () => ({ label: app.label }),
}));
vi.mock("@tauri-store/svelte", () => ({
  getStoreState: async (id: string) => structuredClone(app.state[id] ?? {}),
  setStoreOptions: vi.fn(),
  RuneStore: class {
    constructor(
      public id: string,
      public state: Snapshot,
      public options?: { hooks?: { error?: (error: Error) => void } },
    ) {}
    async stop() {}
    async start() {
      app.opened.push(this.id);
      if (this.id === app.readFailure) {
        this.options?.hooks?.error?.(new Error("cannot read " + this.id));
        return;
      }
      this.state = new Proxy(
        { ...this.state, ...structuredClone(app.state[this.id] ?? {}) },
        {
          set: (target, key, value) => {
            app.frontEndWrites.push(this.id);
            return Reflect.set(target, key, value);
          },
        },
      );
    }
  },
}));
vi.mock("./bindings", () => ({
  commands: {
    backupFailedMonitoringStores: app.backup,
    commitHudMigration: async (id: string, patch: string) => {
      app.commits.push(id);
      if (app.fail === id) return { status: "error", error: "file locked" };
      const next = { ...app.state[id], ...JSON.parse(patch) };
      app.disk[id] = structuredClone(next);
      app.state[id] = next;
      return { status: "ok" };
    },
  },
}));
vi.mock("./live-meter-profile.svelte.js", () => ({
  startLiveProfilePersistence: vi.fn(),
  applyActiveLiveProfileToMirror: vi.fn(),
  extractLiveProfileData: vi.fn(() => ({})),
}));

beforeEach(async () => {
  vi.stubGlobal("sessionStorage", { removeItem: vi.fn() });
  vi.resetModules();
  app.label = "main";
  app.events.clear();
  app.opened = [];
  app.frontEndWrites = [];
  app.commits = [];
  app.fail = "";
  app.readFailure = "";
  const { createDefaultMonitoringSettingsState } = await import(
    "./settings-store"
  );
  const source = createDefaultMonitoringSettingsState();
  source.schemaVersion = 14;
  app.state = {
    monitoring: source,
    hudDisplayLayout: { multiScreen: true, placements: {} },
    minimap: { mapPanel: { x: 55, y: 40, width: 190, scale: 1 } },
  };
  app.disk = structuredClone(app.state);
});
afterEach(() => vi.unstubAllGlobals());

it("persists split-store damage fonts and panel layout before completing the upgrade", async () => {
  const { createDefaultLiveMeterProfileData } = await import(
    "./settings-store"
  );
  const { extractLiveProfileData } = await import(
    "./live-meter-profile.svelte.js"
  );
  vi.mocked(extractLiveProfileData).mockReturnValueOnce(
    createDefaultLiveMeterProfileData(),
  );
  const fontUrl = "data:font/woff2;base64,AAAA";
  app.state["monitoring"] = {};
  app.state["monsterMonitor"] = {
    skillDamageDisplay: {
      enabled: true,
      groups: [
        {
          id: "burst",
          fontUrl,
          fontFamily: "Damage",
          position: { x: 77, y: 44 },
          scale: 1.5,
        },
      ],
    },
  };
  app.disk = structuredClone(app.state);
  const { initializeMonitoringSettings } = await import(
    "./settings-migrations"
  );
  await initializeMonitoringSettings();
  expect(app.disk["skillDamageFonts"]?.["fonts"]).toMatchObject([
    { name: "Damage", dataUrl: fontUrl },
  ]);
  expect(app.commits.indexOf("skillDamageFonts")).toBeLessThan(
    app.commits.indexOf("monitoring"),
  );
  const { loadouts } = app.disk["monitoring"] as MonitoringSettingsState;
  const owner = loadouts.items[0]!;
  const { panelKey } = await import("./hud-layout/model");
  expect(
    loadouts.layoutsById[owner.id]!.panels[panelKey(owner, "damage:burst")],
  ).toEqual({ position: { x: 77, y: 44 }, scale: 1.5 });
});

it.each(["historyGeneral", "challengeWatch", "accessibility"])(
  "does not commit defaults when the legacy %s store cannot load",
  async (id) => {
    vi.stubGlobal("window", {});
    app.state["monitoring"]!["schemaVersion"] = 2;
    app.disk = structuredClone(app.state);
    app.readFailure = id;
    const { initializeMonitoringSettings } = await import(
      "./settings-migrations"
    );
    await expect(initializeMonitoringSettings()).rejects.toThrow(
      "cannot read " + id,
    );
    expect(app.commits).toEqual([]);
    expect(app.state).toEqual(app.disk);
  },
);

it("does not advance the in-process schema or clear old fields when the monitoring file is locked", async () => {
  app.fail = "monitoring";
  for (let attempt = 0; attempt < 2; attempt++) {
    vi.resetModules();
    const { initializeMonitoringSettings } = await import(
      "./settings-migrations"
    );
    await expect(initializeMonitoringSettings()).rejects.toThrow(
      /file locked.*backup-folder/,
    );
    expect(app.state["monitoring"]?.["schemaVersion"]).toBe(14);
    expect(app.state["minimap"]?.["mapPanel"]).toMatchObject({ x: 55, y: 40 });
    expect(app.disk["hudDisplayLayout"]?.["multiScreen"]).toBe(true);
    expect(app.disk).toEqual(app.state);
    expect(app.opened).not.toContain("monitoring");
  }
  app.fail = "";
  vi.resetModules();
  const { initializeMonitoringSettings } = await import(
    "./settings-migrations"
  );
  await expect(initializeMonitoringSettings()).resolves.toEqual({
    status: "ready",
  });
  expect(app.disk["monitoring"]?.["schemaVersion"]).toBe(15);
  expect(app.disk["minimap"]?.["mapPanel"]).toBeNull();
  expect(app.disk["hudDisplayLayout"]?.["cleanupPending"]).toBe(false);
  expect(app.frontEndWrites).not.toContain("monitoring");
});

it("a late live window reads the HUD's committed coordinates and never writes a READY snapshot", async () => {
  const main = await import("./settings-migrations");
  await main.initializeMonitoringSettings();
  const monitoring = app.state["monitoring"] as MonitoringSettingsState;
  const active = monitoring.loadouts.activeId;
  const translated = { x: 155, y: 240 };
  monitoring.loadouts.layoutsById[active]!.panels[
    "minimap:mapPanel"
  ]!.position = translated;
  monitoring.loadouts.layoutCoordinates = "monitor";
  const saves = app.commits.length;
  app.label = "live";
  vi.resetModules();
  const live = await import("./settings-migrations");
  await live.initializeMonitoringSettings();
  const { SETTINGS } = await import("./settings-store");
  const loadouts = SETTINGS.loadouts.state;
  expect(loadouts.layoutCoordinates).toBe("monitor");
  expect(
    loadouts.layoutsById[active]!.panels["minimap:mapPanel"]!.position,
  ).toEqual(translated);
  expect(app.commits).toHaveLength(saves);
  expect(app.frontEndWrites).not.toContain("monitoring");
  expect(app.frontEndWrites).not.toContain("hudDisplayLayout");
});

it("keeps an early HUD off the legacy stores and retries it after the main window recovers", async () => {
  app.label = "hud-overlay";
  const hud = await import("./settings-migrations");
  const startup = expect(hud.initializeMonitoringSettings()).rejects.toThrow(
    "file locked",
  );
  await vi.waitFor(() =>
    expect(app.events.has("monitoring-settings-status")).toBe(true),
  );
  expect(app.opened).toEqual([]);
  app.label = "main";
  app.fail = "monitoring";
  vi.resetModules();
  const main = await import("./settings-migrations");
  await expect(main.initializeMonitoringSettings()).rejects.toThrow(
    "file locked",
  );
  await startup;
  expect(app.opened).not.toContain("monitoring");

  app.fail = "";
  vi.resetModules();
  const retry = await import("./settings-migrations");
  const reload = vi.fn();
  vi.stubGlobal("window", { location: { reload } });
  await retry.initializeMonitoringSettings();
  expect(reload).toHaveBeenCalledOnce();
  expect(app.disk["hudDisplayLayout"]?.["cleanupPending"]).toBe(false);
});
