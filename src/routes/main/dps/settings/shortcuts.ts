import { commands } from "$lib/bindings";
import {
  HUD_INSPECT_TEAMMATE_EVENT,
  HUD_OVERLAY_LABEL,
} from "$lib/hud-overlay";
import { SETTINGS, type TeammateInspectionMode } from "$lib/settings-store";
import {
  setClickthroughPreference,
  toggleClickthroughPreference,
} from "$lib/utils.svelte";
import {
  setOverlayWindowVisible,
  toggleHudDomainWithRestore,
  toggleHudEditing,
  toggleMinimizeMonitorWindows,
  toggleOverlayWindow,
} from "$lib/overlay-window-visibility.svelte";
import { emitTo } from "@tauri-apps/api/event";
import {
  register,
  unregister,
  unregisterAll,
} from "@tauri-apps/plugin-global-shortcut";

export async function setupShortcuts() {
  await unregisterAll();
  const { inspectTeammateMode, ...shortcuts } = SETTINGS.shortcuts.state;
  for (const [cmdId, shortcutKey] of Object.entries(shortcuts)) {
    if (cmdId === "inspectTeammate" && inspectTeammateMode === "alt") continue;
    void registerShortcut(cmdId, shortcutKey);
  }
}

/** Alt is observed by the HUD. Keep the dormant custom binding for later. */
export async function setInspectionMode(mode: TeammateInspectionMode) {
  const shortcuts = SETTINGS.shortcuts.state;
  if (mode === shortcuts.inspectTeammateMode) return;
  const key = shortcuts.inspectTeammate;
  if (key) {
    if (mode === "alt") await unregister(key);
    else await registerShortcut("inspectTeammate", key);
  }
  shortcuts.inspectTeammateMode = mode;
}

export async function registerShortcut(cmdId: string, shortcutKey: string) {
  if (shortcutKey) {
    switch (cmdId) {
      case "showLiveMeter":
        await register(shortcutKey, async (event) => {
          if (event.state === "Pressed") {
            console.log(`Triggered ${cmdId}`);
            await setOverlayWindowVisible("live", true);
          }
        });
        break;

      case "hideLiveMeter":
        await register(shortcutKey, async (event) => {
          if (event.state === "Pressed") {
            console.log(`Triggered ${cmdId}`);
            await setOverlayWindowVisible("live", false);
          }
        });
        break;

      case "toggleLiveMeter":
        await register(shortcutKey, async (event) => {
          if (event.state === "Pressed") {
            console.log(`Triggered ${cmdId}`);
            await toggleOverlayWindow("live");
          }
        });
        break;

      case "toggleOverlayWindow":
        await register(shortcutKey, async (event) => {
          if (event.state === "Pressed") {
            // Flips the persisted switch, same as the toolbox button, so the
            // scene resolver cannot undo it on the next scene change.
            await toggleHudDomainWithRestore("game");
          }
        });
        break;

      case "enableClickthrough":
        await register(shortcutKey, async (event) => {
          if (event.state === "Pressed") {
            console.log(`Triggered ${cmdId}`);
            setClickthroughPreference(true);
          }
        });
        break;

      case "disableClickthrough":
        await register(shortcutKey, async (event) => {
          if (event.state === "Pressed") {
            console.log(`Triggered ${cmdId}`);
            setClickthroughPreference(false);
          }
        });
        break;

      case "toggleClickthrough":
        await register(shortcutKey, async (event) => {
          if (event.state === "Pressed") {
            console.log(`Triggered ${cmdId}`);
            toggleClickthroughPreference();
          }
        });
        break;

      case "resetEncounter":
        await register(shortcutKey, async (event) => {
          if (event.state === "Pressed") {
            commands.resetEncounter();
          }
        });
        break;

      case "toggleBossHp":
        await register(shortcutKey, async (event) => {
          if (event.state === "Pressed") {
            const nextValue =
              !SETTINGS.live.headerCustomization.state.showBossHealth;
            SETTINGS.live.headerCustomization.state.showBossHealth = nextValue;
          }
        });
        break;

      case "togglePauseEncounter":
        await register(shortcutKey, async (event) => {
          if (event.state === "Pressed") {
            try {
              await commands.togglePauseEncounter();
            } catch (e) {
              console.error("Failed to toggle pause encounter", e);
            }
          }
        });
        break;

      case "toggleOverlayEdit":
        await register(shortcutKey, async (event) => {
          if (event.state === "Pressed") {
            await toggleHudEditing();
          }
        });
        break;

      case "inspectTeammate":
        await register(shortcutKey, ({ state }) =>
          emitTo(
            HUD_OVERLAY_LABEL,
            HUD_INSPECT_TEAMMATE_EVENT,
            state === "Pressed",
          ),
        );
        break;

      case "toggleMinimizeAll":
        await register(shortcutKey, async (event) => {
          if (event.state === "Pressed") {
            await toggleMinimizeMonitorWindows();
          }
        });
        break;

      default:
        console.log("Unknown command");
    }
  }
}
