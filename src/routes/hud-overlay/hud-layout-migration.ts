import { currentMonitor, getCurrentWindow } from "@tauri-apps/api/window";
import { commands } from "$lib/bindings";
import type { Panels } from "$lib/hud-layout/model";
import {
  applySavedMigration,
  saveMigrationSnapshot,
} from "$lib/hud-layout/persistence";
import { scaleFrame } from "$lib/hud-layout/transform";
import { translateHudPanelRect } from "$lib/hud-layout-migration";
import { SETTINGS, deepCloneSettings } from "$lib/settings-store";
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

function completed(key: string): boolean {
  return localStorage.getItem(key) === "complete";
}

/** Save the unit with the translated positions. A failed save leaves the
 * source intact, and a missing local marker cannot repeat a saved offset. */
async function saveCoordinates(
  unit: "window" | "monitor",
  translate?: (panels: Panels) => void,
): Promise<void> {
  const loadouts = deepCloneSettings(SETTINGS.loadouts.state);
  if (translate) {
    for (const { panels } of Object.values(loadouts.layoutsById)) {
      translate(panels);
    }
    for (const pending of Object.values(loadouts.pendingLayouts ?? {}))
      translate(pending);
  }
  loadouts.layoutCoordinates = unit;
  await saveMigrationSnapshot("monitoring", { loadouts });
  await applySavedMigration(() => {
    SETTINGS.loadouts.state.layoutsById = loadouts.layoutsById;
    if (loadouts.pendingLayouts)
      SETTINGS.loadouts.state.pendingLayouts = loadouts.pendingLayouts;
    SETTINGS.loadouts.state.layoutCoordinates = unit;
  });
}

async function migrateSeparateOverlayWindows(): Promise<void> {
  if (!completed(LOCAL_MIGRATION_MARKER)) {
    if (
      !SETTINGS.loadouts.state.layoutCoordinates &&
      !completed(MONITOR_MIGRATION_MARKER)
    ) {
      await translateLegacyMinimap();
    }
    localStorage.setItem(LOCAL_MIGRATION_MARKER, "complete");
  }
  const result = await commands.migrateHudLayout(true);
  if (result.status === "error") {
    throw new Error(String(result.error));
  }
}

async function translateLegacyMinimap(): Promise<void> {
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
    await saveCoordinates("window", (panels) => {
      for (const key of ["minimap:mapPanel", "minimap:infoPanel"]) {
        const panel = panels[key];
        if (!panel?.position) continue;
        const { x, y } = translateHudPanelRect(
          { ...panel.position, width: panel.width ?? 0 },
          offset,
          viewport,
        );
        panel.position = { x, y };
      }
    });
  }
}

/**
 * Adds the old window's offset from its monitor to every stored position, so
 * panels keep their place on screen once the window is placed per monitor.
 * The restored window must stay in place until we can recover this offset.
 */
async function migrateToMonitorCoordinates(): Promise<void> {
  const unit = SETTINGS.loadouts.state.layoutCoordinates;
  if (unit === "monitor") {
    if (!completed(MONITOR_MIGRATION_MARKER)) {
      localStorage.setItem(MONITOR_MIGRATION_MARKER, "complete");
    }
    return;
  }
  if (!unit && completed(MONITOR_MIGRATION_MARKER)) {
    // Existing installations may only have the older local marker.
    await saveCoordinates("monitor");
    return;
  }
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
  await saveCoordinates("monitor", (panels) => {
    if (offset.x === 0 && offset.y === 0) return;
    for (const panel of Object.values(panels)) {
      const p = panel.position;
      if (p) panel.position = { x: p.x + offset.x, y: p.y + offset.y };
    }
  });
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
  const devices = SETTINGS.hudDisplayLayout.state;
  if (
    !Object.values(devices.byLoadout).some(
      ({ frame }) => frame && frame.unit !== "page",
    )
  )
    return;
  const scaleFactor = await getCurrentWindow().scaleFactor();
  const factor = (scaleFactor > 0 ? scaleFactor : 1) / pixelRatio();
  const byLoadout = deepCloneSettings(devices.byLoadout);
  for (const local of Object.values(byLoadout)) {
    if (local.frame && local.frame.unit !== "page")
      local.frame = { ...scaleFrame(local.frame, factor), unit: "page" };
  }
  await saveMigrationSnapshot("hudDisplayLayout", { byLoadout });
  await applySavedMigration(() => {
    devices.byLoadout = byLoadout;
  });
}
