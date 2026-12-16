/**
 * @file Shared visibility state for the overlay/companion windows that are
 * toggled from buttons in the main window. The HUD domain keys are logical
 * layers backed by one `hud-overlay` WebView; `live` remains physical.
 */
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { emitTo, listen } from "@tauri-apps/api/event";
import { emitLivePullGate } from "$lib/live-pull-gate";
import {
  isHudDomainEnabled,
  toggleHudDomainEnabled,
} from "$lib/hud-domain-rules.svelte";
import {
  HUD_DOMAINS,
  HUD_EDIT_REQUEST_EVENT,
  HUD_OVERLAY_LABEL,
  HUD_READY_EVENT,
  HUD_STATE_SYNC_EVENT,
  isHudDomain,
  shouldShowHudWindow,
  type HudEditRequestEvent,
  type HudStateSyncEvent,
  type HudDomain,
  type HudDomainVisibility,
} from "$lib/hud-overlay";

export type OverlayWindowLabel = HudDomain | "live";

const visibility = $state<Record<OverlayWindowLabel, boolean>>({
  game: false,
  monster: false,
  minimap: false,
  damage: false,
  live: false,
});
// Reactive so every "edit layout" button shows whether editing is on.
const hudEdit = $state({ editing: false });
let hudReady = false;

if (typeof window !== "undefined") {
  void listen<HudEditRequestEvent>(HUD_EDIT_REQUEST_EVENT, (event) => {
    hudEdit.editing = event.payload.editing;
    // The HUD already finished locally. Echoing this could reopen a failed window.
  });
  void listen(HUD_READY_EVENT, () => {
    hudReady = true;
    void synchronizeHudWindow({ editing: hudEdit.editing });
  });
}

async function resolveActuallyVisible(win: WebviewWindow): Promise<boolean> {
  // isVisible() can still report true while the window is minimized, so both
  // checks are needed to know whether the user can actually see the window.
  const [visible, minimized] = await Promise.all([
    win.isVisible(),
    win.isMinimized(),
  ]);
  return visible && !minimized;
}

export function isOverlayWindowVisible(label: OverlayWindowLabel): boolean {
  return visibility[label];
}

/** Whether the HUD is in layout edit mode, as last requested. */
export function isHudEditActive(): boolean {
  return hudEdit.editing;
}

export async function toggleHudEditing(): Promise<void> {
  hudEdit.editing = !hudEdit.editing;
  await synchronizeHudWindow({ editing: hudEdit.editing });
}

export async function toggleHudDomainWithRestore(
  domain: HudDomain,
): Promise<void> {
  // When the domain is still enabled but the OS minimized the window, the
  // click means "bring it back", not "turn it off".
  if (isHudDomainEnabled(domain)) {
    const win = await WebviewWindow.getByLabel(HUD_OVERLAY_LABEL);
    if (win && (await win.isMinimized())) {
      await synchronizeHudWindow({ minimized: false });
      return;
    }
  }
  toggleHudDomainEnabled(domain);
}

export async function refreshOverlayWindowVisibility(
  label: OverlayWindowLabel,
): Promise<void> {
  try {
    // Logical HUD visibility is authoritative. A hidden shared HWND says
    // nothing about which of its three domains should be restored.
    if (isHudDomain(label)) return;
    const win = await WebviewWindow.getByLabel(label);
    visibility[label] = win ? await resolveActuallyVisible(win) : false;
  } catch (error) {
    console.error(`[overlay-visibility] failed to refresh ${label}`, error);
  }
}

export async function setOverlayWindowVisible(
  label: OverlayWindowLabel,
  shouldShow: boolean,
  opts: { focus?: boolean } = {},
): Promise<void> {
  try {
    if (isHudDomain(label)) {
      visibility[label] = shouldShow;
      await synchronizeHudWindow();
      return;
    }

    const win = await WebviewWindow.getByLabel(label);
    if (!win) return;
    if (shouldShow) {
      await win.show();
      await win.unminimize();
      await emitLivePullGate(win, true);
      if (opts.focus) await win.setFocus();
    } else {
      await emitLivePullGate(win, false);
      await win.hide();
    }
    visibility[label] = shouldShow;
  } catch (error) {
    console.error(`[overlay-visibility] failed to set ${label}`, error);
  }
}

function hudVisibilitySnapshot(): HudDomainVisibility {
  return Object.fromEntries(
    HUD_DOMAINS.map((domain) => [domain, visibility[domain]]),
  ) as HudDomainVisibility;
}

// Only the HUD applies native state, after its window and input are ready.
async function synchronizeHudWindow(
  intent: Omit<HudStateSyncEvent, "visibility"> = {},
): Promise<void> {
  if (!hudReady) return;
  try {
    await emitTo(HUD_OVERLAY_LABEL, HUD_STATE_SYNC_EVENT, {
      visibility: hudVisibilitySnapshot(),
      ...intent,
    } satisfies HudStateSyncEvent);
  } catch (error) {
    console.error(
      "[overlay-visibility] failed to synchronize hud-overlay",
      error,
    );
  }
}

export async function toggleOverlayWindow(
  label: OverlayWindowLabel,
): Promise<void> {
  await refreshOverlayWindowVisibility(label);
  await setOverlayWindowVisible(label, !isOverlayWindowVisible(label), {
    focus: label === "live",
  });
}

export async function toggleMinimizeMonitorWindows(): Promise<void> {
  try {
    const windows = (
      await Promise.all(
        (["live", HUD_OVERLAY_LABEL] as const).map((label) =>
          WebviewWindow.getByLabel(label),
        ),
      )
    ).filter((win): win is WebviewWindow => win !== null);

    const states = await Promise.all(
      windows.map(async (win) => ({
        win,
        visible: await win.isVisible(),
        minimized: await win.isMinimized(),
      })),
    );

    if (states.some((s) => s.visible && !s.minimized)) {
      await Promise.all(
        states
          .filter((s) => s.visible && !s.minimized)
          .map((s) =>
            s.win.label === HUD_OVERLAY_LABEL
              ? synchronizeHudWindow({ minimized: true })
              : s.win.minimize(),
          ),
      );
      return;
    }

    await Promise.all(
      states.map(async (s) => {
        if (s.win.label === HUD_OVERLAY_LABEL) {
          if (shouldShowHudWindow(hudVisibilitySnapshot(), hudEdit.editing)) {
            await synchronizeHudWindow({ minimized: false });
          }
        } else if (s.minimized) {
          await s.win.unminimize();
        } else if (!s.visible) {
          await setOverlayWindowVisible("live", true);
        }
      }),
    );
  } catch (error) {
    console.error("[overlay-visibility] failed to toggle minimize", error);
  }
}
