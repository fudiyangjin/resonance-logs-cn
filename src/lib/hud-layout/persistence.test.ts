import { it, expect, vi } from "vitest";
import {
  applySavedMigration,
  finishLayoutMigration,
  isApplyingSavedMigration,
  saveMigrationSnapshot,
} from "./persistence";

const plugin = vi.hoisted(() => ({
  state: {} as Record<string, Record<string, unknown>>,
  disk: {} as Record<string, Record<string, unknown>>,
  fail: "",
  options: vi.fn(),
  commit: vi.fn(async (id: string, patch: string) => {
    if (plugin.fail === id) return { status: "error", error: "cannot save" };
    const next = { ...plugin.state[id], ...JSON.parse(patch) };
    plugin.disk[id] = structuredClone(next);
    plugin.state[id] = next;
    return { status: "ok" };
  }),
}));
vi.mock("../bindings", () => ({
  commands: { commitHudMigration: plugin.commit },
}));
vi.mock("@tauri-store/svelte", () => ({
  getStoreState: async (id: string) => plugin.state[id] ?? {},
  setStoreOptions: plugin.options,
  RuneStore: class {
    constructor(private id: string) {}
    async destroy() {
      delete plugin.state[this.id];
      delete plugin.disk[this.id];
    }
  },
}));
it("awaits backend patches, retries failed cleanup and never touches committed layouts twice", async () => {
  const panel = { x: 3, y: 4 };
  plugin.state = {
    monitoring: { schemaVersion: 14 },
    minimap: { enabled: true, mapPanel: panel },
    hudLayoutFrame: { frame: { width: 123 } },
    hudDisplayLayout: { placements: { old: panel } },
  };
  plugin.disk = structuredClone(plugin.state);
  const byLoadout = { a: { placements: { now: panel } } };
  await saveMigrationSnapshot("hudDisplayLayout", {
    byLoadout,
    cleanupPending: true,
  });
  expect(plugin.disk["hudDisplayLayout"]).toMatchObject({
    byLoadout,
    placements: { old: panel },
  });
  plugin.fail = "monitoring";
  await expect(
    saveMigrationSnapshot("monitoring", { schemaVersion: 15 }),
  ).rejects.toThrow("cannot save");
  expect(plugin.disk["monitoring"]).toEqual({ schemaVersion: 14 });
  expect(plugin.state["monitoring"]).toEqual({ schemaVersion: 14 });
  expect(plugin.state["minimap"]!["mapPanel"]).toEqual(panel);
  plugin.fail = "";
  await saveMigrationSnapshot("monitoring", { schemaVersion: 15 });
  plugin.fail = "minimap";
  await expect(finishLayoutMigration()).rejects.toThrow("cannot save");
  expect(plugin.disk["hudDisplayLayout"]!["cleanupPending"]).toBe(true);
  expect(plugin.state["minimap"]!["mapPanel"]).toEqual(panel);
  plugin.fail = "";
  await finishLayoutMigration();
  expect(plugin.disk["minimap"]).toEqual({
    enabled: true,
    mapPanel: null,
    infoPanel: null,
  });
  expect(plugin.disk).not.toHaveProperty("hudLayoutFrame");
  expect(plugin.disk["hudDisplayLayout"]).toMatchObject({
    byLoadout,
    placements: null,
    cleanupPending: false,
  });
  plugin.commit.mockClear();
  await finishLayoutMigration();
  expect(plugin.commit).not.toHaveBeenCalled();
});
it("does not create the retired frame file on a fresh install", async () => {
  plugin.state = { hudDisplayLayout: { cleanupPending: true } };
  plugin.disk = structuredClone(plugin.state);
  await finishLayoutMigration();
  expect(plugin.options).toHaveBeenCalledWith("hudLayoutFrame", {
    saveOnExit: false,
  });
  expect(plugin.disk).not.toHaveProperty("hudLayoutFrame");
});

it("suppresses only the committed local assignment and releases the guard after errors", async () => {
  expect(isApplyingSavedMigration()).toBe(false);
  await applySavedMigration(() =>
    expect(isApplyingSavedMigration()).toBe(true),
  );
  expect(isApplyingSavedMigration()).toBe(false);
  await expect(
    applySavedMigration(() => {
      throw new Error("interrupted");
    }),
  ).rejects.toThrow("interrupted");
  expect(isApplyingSavedMigration()).toBe(false);
});
