import { currentMonitor, getCurrentWindow } from "@tauri-apps/api/window";
import { commands } from "$lib/bindings";
import {
  rememberLayoutFrame,
  storedLayoutFrame,
} from "$lib/hud-layout/local-frame";
import { offsetTransform, scaleFrame } from "$lib/hud-layout/transform";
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
  await migrateFrameToPagePixels();
}

function pixelRatio(): number {
  return window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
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
    const divisor = pixelRatio();
    const offset = {
      x: migration.minimapOffsetX / divisor,
      y: migration.minimapOffsetY / divisor,
    };
    const viewport = { width: window.innerWidth, height: window.innerHeight };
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
 * The restored window must stay in place until we can recover this offset.
 */
async function migrateToMonitorCoordinates(): Promise<void> {
  if (localStorage.getItem(MONITOR_MIGRATION_MARKER) === "complete") return;
  const [monitor, position] = await Promise.all([
    currentMonitor(),
    getCurrentWindow().outerPosition(),
  ]);
  if (!monitor)
    throw new Error("Cannot migrate HUD positions without a monitor");
  const scale = pixelRatio();
  const offset = roundPoint({
    x: (position.x - monitor.position.x) / scale,
    y: (position.y - monitor.position.y) / scale,
  });
  if (offset.x !== 0 || offset.y !== 0) {
    applyHudLayoutTransform(offsetTransform(offset));
  }
  localStorage.setItem(MONITOR_MIGRATION_MARKER, "complete");
}

/**
 * A frame without a unit measured the monitor and the game window over
 * Tauri's `scaleFactor`, which leaves out Windows' text size; the panels'
 * boxes were measured in the page all along. Rescales it to the page's pixel
 * ratio, so it still matches the game window and edit mode does not ask to
 * follow a change that never happened. The frame then carries its unit, so
 * a restored older frame is converted too and a converted one never twice.
 */
async function migrateFrameToPagePixels(): Promise<void> {
  const frame = storedLayoutFrame();
  if (!frame || frame.unit === "page") return;
  const scaleFactor = await getCurrentWindow().scaleFactor();
  const factor = (scaleFactor > 0 ? scaleFactor : 1) / pixelRatio();
  rememberLayoutFrame({ ...scaleFrame(frame, factor), unit: "page" });
}
