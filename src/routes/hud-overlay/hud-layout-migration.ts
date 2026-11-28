import { currentMonitor, getCurrentWindow } from "@tauri-apps/api/window";
import { commands } from "$lib/bindings";
import { offsetTransform } from "$lib/hud-layout/transform";
import { applyHudLayoutTransform } from "$lib/hud-layout/walk";
import { translateHudPanelRect } from "$lib/hud-layout-migration";
import { SETTINGS } from "$lib/settings-store";
import { roundPoint } from "./hud-geometry";

const LOCAL_MIGRATION_MARKER = "hud-overlay-layout-migration-v1";
/** Panel positions went from window- to monitor-relative. */
const MONITOR_MIGRATION_MARKER = "hud-overlay-layout-migration-v2";

export async function migrateLegacyHudLayout(): Promise<void> {
  await migrateSeparateOverlayWindows();
  await migrateToMonitorCoordinates();
}

async function migrateSeparateOverlayWindows(): Promise<void> {
  if (localStorage.getItem(LOCAL_MIGRATION_MARKER) === "complete") {
    await completeBackendMigration();
    return;
  }

  const prepared = await commands.migrateHudLayout(false);
  if (prepared.status === "error") {
    throw new Error(String(prepared.error));
  }

  const migration = prepared.data;
  if (migration.translateMinimap) {
    const currentWindow = getCurrentWindow();
    const [scaleFactor, physicalSize] = await Promise.all([
      currentWindow.scaleFactor(),
      currentWindow.innerSize(),
    ]);
    const divisor = scaleFactor > 0 ? scaleFactor : 1;
    const offset = {
      x: migration.minimapOffsetX / divisor,
      y: migration.minimapOffsetY / divisor,
    };
    const viewport = {
      width: physicalSize.width / divisor,
      height: physicalSize.height / divisor,
    };
    const minimap = SETTINGS.minimap.state;
    Object.assign(minimap, {
      mapPanel: translateHudPanelRect(minimap.mapPanel, offset, viewport),
      infoPanel: translateHudPanelRect(minimap.infoPanel, offset, viewport),
    });
  }

  localStorage.setItem(LOCAL_MIGRATION_MARKER, "complete");
  await completeBackendMigration();
}

async function completeBackendMigration(): Promise<void> {
  const completed = await commands.migrateHudLayout(true);
  if (completed.status === "error") {
    throw new Error(String(completed.error));
  }
}

/**
 * Adds the old window's offset from its monitor to every stored position, so
 * panels keep their place on screen once the window is placed per monitor.
 * Runs before the window is first moved; without a monitor it waits for the
 * next launch.
 */
async function migrateToMonitorCoordinates(): Promise<void> {
  if (localStorage.getItem(MONITOR_MIGRATION_MARKER) === "complete") return;
  const [monitor, position] = await Promise.all([
    currentMonitor(),
    getCurrentWindow().outerPosition(),
  ]);
  if (!monitor) return;
  const scale = monitor.scaleFactor > 0 ? monitor.scaleFactor : 1;
  const offset = roundPoint({
    x: (position.x - monitor.position.x) / scale,
    y: (position.y - monitor.position.y) / scale,
  });
  if (offset.x !== 0 || offset.y !== 0) {
    applyHudLayoutTransform(offsetTransform(offset));
  }
  localStorage.setItem(MONITOR_MIGRATION_MARKER, "complete");
}
