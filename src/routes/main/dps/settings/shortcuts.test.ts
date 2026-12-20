import { afterEach, expect, it, vi } from "vitest";
import { emitTo } from "@tauri-apps/api/event";
import {
  register,
  unregister,
  unregisterAll,
} from "@tauri-apps/plugin-global-shortcut";
import {
  HUD_INSPECT_TEAMMATE_EVENT,
  HUD_OVERLAY_LABEL,
} from "$lib/hud-overlay";
import { SETTINGS, teammateInspectionKey } from "$lib/settings-store";
import { setInspectionMode, setupShortcuts } from "./shortcuts";

vi.mock("@tauri-apps/plugin-global-shortcut", () => ({
  register: vi.fn(),
  unregister: vi.fn(),
  unregisterAll: vi.fn(),
}));
vi.mock("@tauri-apps/api/event", () => ({ emitTo: vi.fn(), listen: vi.fn() }));
vi.mock("$lib/utils.svelte", () => ({}));
vi.mock("$lib/overlay-window-visibility.svelte", () => ({}));

const shortcuts = SETTINGS.shortcuts.state;
const initial = { ...shortcuts };
afterEach(() => {
  Object.assign(shortcuts, initial);
  vi.clearAllMocks();
});

it("never reserves Alt or a saved but inactive shortcut at startup", async () => {
  shortcuts.inspectTeammate = "ctrl+i";
  await setupShortcuts();
  expect(unregisterAll).toHaveBeenCalledOnce();
  expect(register).not.toHaveBeenCalled();
  expect(teammateInspectionKey()).toBe("Alt");
});

it("switches exclusively, preserving the custom key and forwarding both edges to the HUD", async () => {
  shortcuts.inspectTeammate = "ctrl+i";
  await setInspectionMode("shortcut");
  await setInspectionMode("shortcut");
  expect(teammateInspectionKey()).toBe("ctrl+i");
  expect(register).toHaveBeenCalledExactlyOnceWith(
    "ctrl+i",
    expect.any(Function),
  );
  const onKey = vi.mocked(register).mock.calls[0]![1];
  for (const state of ["Pressed", "Released"] as const) {
    onKey({ state, id: 1, shortcut: "ctrl+i" });
    expect(emitTo).toHaveBeenLastCalledWith(
      HUD_OVERLAY_LABEL,
      HUD_INSPECT_TEAMMATE_EVENT,
      state === "Pressed",
    );
  }
  await setInspectionMode("alt");
  expect(unregister).toHaveBeenCalledExactlyOnceWith("ctrl+i");
  expect(teammateInspectionKey()).toBe("Alt");
  expect(shortcuts.inspectTeammate).toBe("ctrl+i");
});

it("leaves an unbound custom mode off and restores a bound one on restart", async () => {
  await setInspectionMode("shortcut");
  expect(teammateInspectionKey()).toBe("");
  expect(register).not.toHaveBeenCalled();
  shortcuts.inspectTeammate = "ctrl+i";
  await setupShortcuts();
  expect(register).toHaveBeenCalledExactlyOnceWith(
    "ctrl+i",
    expect.any(Function),
  );
});
