import { tick } from "svelte";
import { getStoreState, RuneStore, setStoreOptions } from "@tauri-store/svelte";
import { commands } from "../bindings";
import type { DeviceLayouts } from "./model";

type Snapshot = Record<string, unknown>;

type MigrationStore =
  | "monitoring"
  | "hudDisplayLayout"
  | "minimap"
  | "skillDamageFonts";

let applying = false;
export function isApplyingSavedMigration(): boolean {
  return applying;
}

/** Only the HUD starts its coordinate conversion with live RuneStores.
 * Skip the watcher's echo of the already committed local assignment. */
export async function applySavedMigration(update: () => void) {
  applying = true;
  try {
    update();
    await tick();
  } finally {
    applying = false;
  }
}

export async function saveMigrationSnapshot(
  id: MigrationStore,
  value: Snapshot,
) {
  const result = await commands.commitHudMigration(id, JSON.stringify(value));
  if (result.status === "error")
    throw new Error(`Failed to save HUD migration in ${id}: ${result.error}`);
}

// The backend extends the root object on patch. Clear retired keys explicitly.
// Frontend stores only accept current fields in beforeFrontendSync.
export async function finishLayoutMigration() {
  const device = await getStoreState<
    Partial<DeviceLayouts> & { cleanupPending?: boolean }
  >("hudDisplayLayout");
  if (!device.cleanupPending) return;
  const minimap = await getStoreState<Snapshot>("minimap");
  if (minimap["mapPanel"] || minimap["infoPanel"]) {
    await saveMigrationSnapshot("minimap", { mapPanel: null, infoPanel: null });
  }
  // Reading a missing store registers it for saving on exit. Only destroy
  // a real legacy file, after both new stores have been committed.
  const id = "hudLayoutFrame";
  const frame = await getStoreState<Snapshot>(id);
  if ("frame" in frame)
    await new RuneStore(id, {}, { autoStart: false }).destroy();
  else await setStoreOptions(id, { saveOnExit: false });
  await saveMigrationSnapshot("hudDisplayLayout", {
    placements: null,
    multiScreen: null,
    baseDisplayId: null,
    cleanupPending: false,
  });
}
